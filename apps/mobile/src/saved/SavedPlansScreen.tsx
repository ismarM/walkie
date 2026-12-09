import { savedScheduleFields } from '../plan-schedule';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput } from 'react-native';
import { SavedPlanSchema, SavedTrailPlanSchema, formatHikingDistance, hikeSourceFromStored, type HikeSource, type SavedPlan, type SavedTrailPlan, type StoredPlan } from '@walkie/shared';
import type { TrailPlanSession } from '../trail/use-trail-plan';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { Button } from '../components/ui';
import type { PlanningSession } from '../use-planning-session';
import type { RouteDraftSession } from '../use-route-draft';
import { createStrings, stopStrings } from '../strings';
import { usePlansStore } from './PlansStoreProvider';
import { usePackingProgress } from '../packing-progress';
const startSource = (stored: StoredPlan): HikeSource | null => { try { return hikeSourceFromStored(stored, Date.now()); } catch { return null; } };
export function SavedPlansScreen({session, onOpen, createSession, onOpenCreate, trailSession, onOpenTrail, onStartHike, onOpenHistory}: {session:PlanningSession; onOpen:()=>void;
  // F3: Create plans reopen in "Ustvari svojo pot"; absent props keep the F2 behaviour.
  createSession?: RouteDraftSession; onOpenCreate?: () => void;
  // F6b: plans on the line of a catalogue trail reopen in "Načrt pohoda" from their own stored copy.
  trailSession?: TrailPlanSession; onOpenTrail?: (routeId: string) => void;
  // F7: start a hike directly from a saved plan of either kind. The plan's own stored line is used; nothing is recalculated.
  onStartHike?: (source: HikeSource | null) => void; onOpenHistory?: () => void}) {
  const store = usePlansStore();
  const experience = useOptionalHikerProfile()?.profile?.experience ?? null;
  const packing = usePackingProgress();
  const [name, setName] = useState('Moj pohod'), [error, setError] = useState<string|null>(null);
  // "Urejanje: X" is bound to the Planner selection it was opened/saved in. Selecting
  // another route or plan changes session.selectionId, which detaches it, so saving can
  // never overwrite X with an unrelated route.
  const [edited, setEdited] = useState<{plan: SavedPlan; selection: number}|null>(null);
  const editing = edited && edited.selection === session.selectionId ? edited.plan : null;
  const setEditing = (plan: SavedPlan|null, selection = session.selectionId) => setEdited(plan ? {plan, selection} : null);
  useEffect(() => { setName(editing?.name ?? 'Moj pohod'); }, [editing?.id]);
  /** The stored version of a plan, or null if it was deleted or is unreadable. */
  function stored(id: string): SavedPlan | null {
    const record = store.records.find(r => r.id === id);
    if (!record) return null;
    try { const parsed = SavedPlanSchema.safeParse(JSON.parse(record.payload)); return parsed.success ? parsed.data : null; } catch { return null; }
  }
  async function save(copy = false) {
    try {
      if (!session.plan || !session.plannedHike) return;
      if (!copy && editing) {
        // Never overwrite a plan that was deleted or changed elsewhere (e.g. another device).
        const current = stored(editing.id);
        if (!current || current.revision !== editing.revision) {
          Alert.alert(current ? 'Načrt je bil medtem spremenjen' : 'Načrt ne obstaja več',
            'Izvirnega načrta ne bom prepisal. Shranim trenutno pot kot nov načrt?',
            [{text:'Prekliči',style:'cancel'}, {text:'Shrani kot nov načrt',onPress:() => void save(true)}]);
          return;
        }
      }
      const id = !copy && editing ? editing.id : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const plan = SavedPlanSchema.parse({id, name, routeId:session.selectedRoute?.id ?? null,
        geometrySource:'openrouteservice', orderedWaypoints:[session.plannedHike.start, session.plannedHike.end],
        plannedStops:[], revision:!copy && editing ? editing.revision + 1 : 1,
        lastModified:new Date().toISOString(), request:session.plannedHike, results:session.plan,
        ...savedScheduleFields(session.schedule.state, {results:session.plan})});
      await store.write(id, JSON.stringify(plan)); session.schedule.bindPlan(id); setEditing(plan); setError(null);
    } catch {setError('Načrta ni mogoče shraniti. Preveri ime, velikost trase ali počakaj na sinhronizacijo.');}
  }
  function open(plan: SavedPlan) {
    if (plan.editor === 'create') {
      if (!createSession || !onOpenCreate) return;
      const applyCreate = () => {createSession.restore(plan); onOpenCreate();};
      if (createSession.draft.points.length) Alert.alert(createStrings.openTitle, createStrings.openBody, [{text:'Prekliči',style:'cancel'}, {text:'Odpri',onPress:applyCreate}]);
      else applyCreate();
      return;
    }
    const apply = () => {const selection = session.restore(plan); setEditing(plan, selection); setName(plan.name); onOpen();};
    if (session.start || session.end || session.plan) Alert.alert('Odpri shranjeni načrt?', 'Trenutna izbira v planerju bo zamenjana.', [{text:'Prekliči',style:'cancel'}, {text:'Odpri',onPress:apply}]);
    else apply();
  }
  function trailRow(plan: SavedTrailPlan) {
    return <ScrollView key={plan.id} contentContainerStyle={{gap:8,paddingVertical:12}} testID={`saved-trail-${plan.id}`}>
      <Text>{plan.name} · v{plan.revision}</Text>
      <Text>Pot iz kataloga · Nepregledano · {plan.trail.name} · {formatHikingDistance(plan.trail.distanceMeters)}{plan.direction === 'return-same-way' ? ' · tja in nazaj' : ''}{plan.stops.length ? ` · postankov: ${plan.stops.length}` : ''}. Črta poti je shranjena v načrtu. Shranjeno {plan.lastModified.slice(0,10)}.</Text>
      {trailSession && onOpenTrail && <Button title={`Odpri pohod: ${plan.name}`} onPress={() => {trailSession.restore(plan, experience); onOpenTrail(plan.routeId);}} />}
      {onStartHike && <Button title={`Začni pohod: ${plan.name}`} icon="play" onPress={() => onStartHike(startSource({kind: 'catalogue-trail', plan}))} />}
      <Button title={`Izbriši: ${plan.name}`} disabled={store.busy} onPress={() => Alert.alert('Izbrišem načrt?', plan.name, [{text:'Prekliči',style:'cancel'}, {text:'Izbriši',style:'destructive',onPress:() => {void store.write(plan.id, '', true).then(() => {packing?.remove(plan.id);}).catch(() => setError('Brisanje ni uspelo. Poskusi znova.'));}}])} />
    </ScrollView>;
  }
  return <ScrollView contentContainerStyle={{padding:24,gap:16}}><Text accessibilityRole="header" style={{fontSize:28}}>Moje poti</Text>
    <Text>{store.status}</Text>
    {onOpenHistory && <Button title="Moji pohodi" variant="secondary" icon="history" onPress={onOpenHistory} />}
    {onOpenCreate && createSession && <Button title={createStrings.entry} variant="secondary" onPress={onOpenCreate} />}<Button title="Poskusi sinhronizirati" disabled={!store.ready || store.busy} onPress={() => void store.sync()} />
    <TextInput accessibilityLabel="Ime načrta" value={name} maxLength={100} onChangeText={setName} style={{padding:12,borderWidth:1}} />
    <Button title="Shrani nov načrt" onPress={() => {setEditing(null); setName('Moj pohod');}} />
    <Text>{editing ? `Urejanje: ${editing.name}` : 'Nov shranjeni načrt'}</Text>
    <Button title={editing ? 'Shrani spremembe načrta' : 'Shrani trenutni načrt'} disabled={!session.plan || !store.ready || store.busy} onPress={() => void save()} />
    {editing && <Button title="Shrani kot novo kopijo" disabled={!session.plan || store.busy} onPress={() => void save(true)} />}
    {error && <Text accessibilityRole="alert">{error}</Text>}
    {store.ready && store.records.length === 0 && <Text>Še nimaš shranjenih načrtov. Najprej izračunaj pot v planerju.</Text>}
    {store.records.map(record => {
      let payload: unknown; try {payload = JSON.parse(record.payload);} catch {return <Text key={record.id}>Načrta ni mogoče prebrati.</Text>;}
      const trailParsed = SavedTrailPlanSchema.safeParse(payload);
      if (trailParsed.success) return trailRow(trailParsed.data);
      const parsed = SavedPlanSchema.safeParse(payload);
      if (!parsed.success) return <Text key={record.id}>Nepodprta različica načrta.</Text>;
      const plan = parsed.data;
      return <ScrollView key={plan.id} contentContainerStyle={{gap:8,paddingVertical:12}}><Text>{plan.name} · {plan.request.date} · v{plan.revision}</Text>
        <Text>{plan.editor === 'create' ? `Ustvari svojo pot · ${plan.orderedWaypoints.length} točk · ${plan.plannedStops.length ? `${stopStrings.stopsInPlan(plan.plannedStops.length)} · ` : ''}` : ''}Izračun ORS · shranjeni rezultati z dne {plan.lastModified.slice(0,10)}. Vreme se ne osveži samodejno.</Text>
        <Button title={`Odpri / uredi: ${plan.name}`} onPress={() => open(plan)} />
        {onStartHike && <Button title={`Začni pohod: ${plan.name}`} icon="play" onPress={() => onStartHike(startSource({kind: 'ors', plan}))} />}
        <Button title={`Izbriši: ${plan.name}`} disabled={store.busy} onPress={() => Alert.alert('Izbrišem načrt?', plan.name, [{text:'Prekliči',style:'cancel'}, {text:'Izbriši',style:'destructive',onPress:() => {void store.write(plan.id, '', true).then(() => {packing?.remove(plan.id); if (editing?.id === plan.id) setEditing(null);}).catch(() => setError('Brisanje ni uspelo. Poskusi znova.'));}}])} />
      </ScrollView>;
    })}
  </ScrollView>;
}
