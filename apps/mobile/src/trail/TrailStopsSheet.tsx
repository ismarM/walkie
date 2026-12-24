import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { formatHikingDistance, highestPoint, poiLineOf, stopCapacity, stopFromPoi, type TrailStop } from '@walkie/shared';
import { Button, Disclosure, Icon, InlineStatus } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { requestRoutePois } from '../poi-api';
import { BreakRow } from '../preparation/BreaksSheet';
import { poiCategoryLabels, prepStrings } from '../strings';
import { spacing, typography } from '../theme';
import { trailStrings as t } from './trail-strings';
import { stopFromKeyPoint, type TrailPlanSession, type TrailStops } from './use-trail-plan';

const EDGE = 50; // metres from the start and the end where a stop makes no sense
type PoiState = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string} | {kind: 'done'; stops: TrailStop[]; partial: boolean};

/** "Odmori na poti" of a catalogue route: stops on its own line (F6b §9), their breaks and the break at the turning point. "Shrani" applies all of it. */
export function TrailStopsSheet({session, onClose}: {session: TrailPlanSession; onClose: () => void}) {
  const draft = session.draft!, {copy} = draft, back = draft.direction === 'return-same-way';
  const [value, setValue] = useState<TrailStops>({stops: draft.stops, includeHighest: draft.includeHighest, turnAroundBreakMinutes: draft.turnAroundBreakMinutes});
  const [message, setMessage] = useState<string | null>(null);
  const [poi, setPoi] = useState<PoiState>({kind: 'idle'});
  const built = session.tryStops(value), summit = built.ok ? built.plan.summit : null, highest = highestPoint(copy);
  const stops = [...value.stops].sort((a, b) => a.alongMeters - b.alongMeters), chosen = new Set(stops.map(stop => stop.id));
  const left = Math.max(0, stopCapacity(draft.direction, summit !== null) - stops.length);
  const inside = (stop: TrailStop) => stop.alongMeters >= EDGE && stop.alongMeters <= copy.distanceMeters - EDGE;
  const candidates = copy.keyPoints.map(stopFromKeyPoint).filter(stop => inside(stop) && !chosen.has(stop.id));
  const found = poi.kind === 'done' ? poi.stops.filter(stop => !chosen.has(stop.id)) : [];

  /** An edit that cannot be planned is refused with its reason; the list stays as it was. */
  function change(next: TrailStops) {
    const result = session.tryStops(next);
    if (result.ok) { setValue(next); setMessage(null); } else setMessage(t.issue[result.issue]);
  }
  const add = (stop: TrailStop) => change({...value, stops: [...value.stops, stop]});
  // F4 discovery on the one-way catalogue line; only points within 75 m of the line can become stops. The line is never rerouted.
  async function findPoi() {
    const line = poiLineOf(copy), url = process.env.EXPO_PUBLIC_API_URL;
    if (!line) { setPoi({kind: 'error', message: t.poiTooLong}); return; }
    if (!url) { setPoi({kind: 'error', message: prepStrings.noConnection}); return; }
    setPoi({kind: 'loading'});
    try {
      const response = await requestRoutePois(url, line, false);
      const near = response.items.map(item => stopFromPoi(copy, item, poiCategoryLabels[item.category])).filter((stop): stop is TrailStop => stop !== null);
      setPoi({kind: 'done', stops: near.filter(inside).sort((a, b) => a.alongMeters - b.alongMeters), partial: response.status !== 'complete'});
    } catch (error) { setPoi({kind: 'error', message: error instanceof Error ? error.message : t.poiNone}); }
  }
  const candidate = (stop: TrailStop) => <Pressable key={stop.id} accessibilityRole="button" accessibilityLabel={`${t.addStop}: ${stop.label}`} onPress={() => add(stop)} style={styles.candidate}>
    <Icon name="plus-circle-outline" /><View style={styles.flex}><Text style={typography.body}>{stop.label}</Text>
      <Text style={typography.caption}>{stop.category ? `${poiCategoryLabels[stop.category]} · ` : ''}{formatHikingDistance(stop.alongMeters)} od začetka</Text></View></Pressable>;
  return <Sheet testID="breaks-sheet" title={prepStrings.breaks} closeLabel={prepStrings.close} onClose={onClose}
    footer={<>{message && <InlineStatus kind="error" message={message} />}
      <Button title={prepStrings.save} onPress={() => { const issue = session.setStops(value); if (issue) setMessage(t.issue[issue]); else onClose(); }} /></>}>
    <View testID="trail-stops">
      {stops.length === 0 && <Text style={typography.caption}>{t.stopsEmpty}</Text>}
      {stops.map((stop, index) => <BreakRow key={stop.id} label={stop.label} distanceMeters={stop.alongMeters} minutes={stop.breakMinutes} first={index === 0}
        onChange={minutes => change({...value, stops: value.stops.map(entry => entry.id === stop.id ? {...entry, breakMinutes: minutes} : entry)})}
        onRemove={() => change({...value, stops: value.stops.filter(entry => entry.id !== stop.id)})} removeLabel={t.removeStop(stop.label)} />)}
      {back && <BreakRow label={t.turnBreak} distanceMeters={copy.distanceMeters} minutes={value.turnAroundBreakMinutes} first={stops.length === 0}
        onChange={minutes => change({...value, turnAroundBreakMinutes: minutes})} />}
    </View>
    {highest && (summit || !value.includeHighest) && <View style={styles.candidate}><Switch accessibilityLabel="Najvišja točka" value={value.includeHighest} onValueChange={includeHighest => change({...value, includeHighest})} />
      <Text style={[typography.caption, styles.flex]}>{t.summit(highest.elevationMeters)}</Text></View>}
    <Text style={typography.caption}>{t.stopsLeft(left)}</Text>
    {candidates.length > 0 ? <Disclosure title={t.addStop} summary={t.alongRoute(candidates.length)}>{candidates.map(candidate)}</Disclosure> : <Text style={typography.caption}>{t.noCandidates}</Text>}
    <Button title={poi.kind === 'error' ? t.poiRetry : t.poiFind} icon="map-search-outline" variant="secondary" disabled={poi.kind === 'loading'} onPress={() => { void findPoi(); }} />
    {poi.kind === 'loading' && <InlineStatus kind="loading" message={t.poiLoading} />}
    {poi.kind === 'error' && <InlineStatus kind="error" message={poi.message} />}
    {poi.kind === 'done' && <View testID="trail-poi-results" style={styles.results}>
      {poi.partial && <InlineStatus kind="info" message={t.poiPartial} />}
      {found.length === 0 ? <Text style={typography.caption}>{t.poiNone}</Text> : <Disclosure title={t.poiFound(found.length)} summary={t.poiAttribution}>{found.map(candidate)}</Disclosure>}
      <Text style={typography.caption}>{t.poiAttribution}</Text>
    </View>}
  </Sheet>;
}
const styles = StyleSheet.create({
  candidate: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48}, flex: {flex: 1}, results: {gap: spacing.xs},
});
