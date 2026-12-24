import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { emptyAnswers, haversineMeters, HIKING_AREA_LABELS, queryCatalogue, rankCatalogue, SLOVENIA_REGION, type HikingArea, type MapRegion, type RouteSummary } from '@walkie/shared';
import { currentPoint, openSettings, type LocationFailure } from '../device-location';
import { DiscoverMap } from '../components/DiscoverMap';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { catalogueNote } from '../catalogue/catalogue-format';
import { ASCENT_BANDS, DESTINATIONS, LENGTH_BANDS, LEVELS, NEAR_RADII_KM, SORTS, activeChips, emptyFilters, filterCount, stateFromPreset, toQuery, toggle, type DiscoverPreset, type FilterState } from '../catalogue/discover-filters';
import { DESTINATION_LABEL } from '../catalogue/catalogue-format';
import { RouteRow } from '../components/DiscoverCards';
import { Button, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { useSharedFavorites } from '../FavoritesProvider';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { colors, radii, spacing, typography } from '../theme';

// F6C C4: Raziskuj — the whole catalogue in one calm list: search, a few useful filters, sorting, honest route rows.
// Filters only use measured or tagged facts. There is no walking-time filter. A route without elevation is hidden by an
// ascent filter and the screen says how many were hidden. Cached, stale and offline states are explicit.
const REGION_CHIP = 'V moji regiji';

function Chip({label, selected, onPress}: {label: string; selected: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={onPress}
    style={({pressed}) => [styles.chip, selected && styles.chipOn, pressed && {opacity: 0.8}]}>
    <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text></Pressable>;
}
function Group({title, children}: {title: string; children: React.ReactNode}) {
  return <View style={styles.group}><Text style={styles.groupTitle}>{title}</Text><View style={styles.chips}>{children}</View></View>;
}

const LOCATION_TEXT: Record<LocationFailure, string> = {
  denied: 'Brez dovoljenja za lokacijo ne moremo najti poti v bližini. Dovoljenje lahko dovoliš, ko znova pritisneš »Blizu mene«.',
  blocked: 'Dostop do lokacije je izključen. Vklopi ga v nastavitvah, če želiš poti v bližini.',
  services_off: 'Lokacijske storitve so izklopljene. Vklopi jih v nastavitvah telefona.',
  timeout: 'Položaja nismo dobili pravočasno. Poskusi znova na prostem.',
  outside: 'Zdi se, da si zunaj Slovenije, zato poti v bližini ne prikažemo.',
  unavailable: 'Položaja trenutno ni mogoče dobiti.',
};

export function DiscoverScreen({preset, presetKey, onBack, onSelectCatalogue, active = true}: {
  preset?: DiscoverPreset | undefined; presetKey: string; onBack: () => void; onSelectCatalogue: (id: string) => void; active?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const cat = useCatalogue();
  const favorites = useSharedFavorites();
  const hiker = useOptionalHikerProfile();
  const answers = hiker?.answers ?? emptyAnswers();
  const [state, setState] = useState<FilterState>(() => stateFromPreset(preset, answers));
  const [panel, setPanel] = useState<'filters' | 'sort' | null>(null);
  // List ⇄ map share one filter state. The map frame and the selected pin survive a trip to Details and back.
  const [mode, setMode] = useState<'list' | 'map'>('list');
  const [mapRegion, setMapRegion] = useState<MapRegion>(SLOVENIA_REGION);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationFailure | null>(null);
  // Opened again from Home with another preset: start from that preset.
  useEffect(() => { setState(stateFromPreset(preset, answers)); setPanel(null); setSelectedId(null); setLocationError(null); }, [presetKey]);

  const ready = cat.status === 'ready' && cat.routes.length > 0;
  const query = useMemo(() => toQuery(state, answers), [state, hiker?.profile]);
  const result = useMemo(() => {
    if (!ready) return {routes: [] as RouteSummary[], total: 0, excludedUnknown: {ascent: 0, duration: 0}};
    const base = queryCatalogue(cat.routes, {...query, sort: query.sort === 'recommended' ? 'recommended' : query.sort});
    if (query.sort !== 'recommended') return base;
    // "Priporočeno": the F5P order over the filtered routes; held routes (when shown) come last.
    const ranked = rankCatalogue(base.routes, answers, {includeHeld: true, diversify: false}).map(item => ({route: item.route, reason: item.reasons[0]?.label}));
    return {...base, routes: ranked.map(item => item.route), reasons: new Map(ranked.map(item => [item.route.id, item.reason]))};
  }, [cat.routes, ready, query, hiker?.profile]);
  const reasons = (result as {reasons?: Map<string, string | undefined>}).reasons;
  // Recommendations for the map and the preview: the same F5P reasons, computed over the filtered routes (held routes get none).
  const mapReasons = useMemo(() => {
    const out = new Map<string, string>();
    for (const item of rankCatalogue(result.routes, answers, {includeHeld: false, diversify: false})) if (item.reasons[0]) out.set(item.route.id, item.reasons[0].label);
    return out;
  }, [result.routes, hiker?.profile]);
  const suggested = useMemo(() => new Set(mapReasons.keys()), [mapReasons]);
  const fitKey = useMemo(() => `${result.routes.length}:${result.routes[0]?.id ?? ''}:${result.routes.at(-1)?.id ?? ''}:${state.near ? `${state.near.latitude},${state.near.longitude},${state.nearKm}` : ''}`, [result.routes, state.near, state.nearKm]);
  const selected = selectedId ? result.routes.find(r => r.id === selectedId) ?? null : null;
  const distanceTo = (route: RouteSummary) => state.near ? `${Math.round(haversineMeters(state.near, route.start) / 1000)} km od tebe` : undefined;
  async function toggleNear() {
    setLocationError(null);
    if (state.near) { setState(current => { const {near: _n, ...rest} = current; return {...rest, sort: current.sort === 'nearest' ? 'recommended' : current.sort}; }); return; }
    setLocating(true);
    const fix = await currentPoint();   // one foreground fix, only now, only on this tap; never stored or sent
    setLocating(false);
    if (!fix.ok) { setLocationError(fix.reason); return; }
    setState(current => ({...current, near: {latitude: fix.point.latitude, longitude: fix.point.longitude}, sort: 'nearest'}));
    setSelectedId(null);
  }
  const chips = activeChips(state);
  const note = catalogueNote({status: cat.status, freshness: cat.freshness, checkedAt: cat.checkedAt, routeCount: cat.routes.length});
  const region = answers.homeRegion !== null && answers.homeRegion !== 'outside-slovenia' ? answers.homeRegion : null;
  const areas = useMemo(() => [...new Set(cat.routes.map(r => r.area).filter((a): a is HikingArea => a !== null))], [cat.routes]);
  const sortLabel = SORTS.find(s => s.id === state.sort)?.label ?? 'Priporočeno';
  const set = (patch: Partial<FilterState>) => setState(current => ({...current, ...patch}));

  const switcher = <View accessibilityRole="tablist" style={styles.switch}>
    {(['list', 'map'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityLabel={value === 'list' ? 'Seznam' : 'Zemljevid'} accessibilityState={{selected: mode === value}}
      onPress={() => { setMode(value); setPanel(null); }} style={[styles.switchItem, mode === value && styles.switchOn]}>
      <Icon name={value === 'list' ? 'format-list-bulleted' : 'map-outline'} size={18} color={mode === value ? colors.onForest : colors.primary} />
      <Text style={[styles.switchText, mode === value && styles.switchTextOn]}>{value === 'list' ? 'Seznam' : 'Zemljevid'}</Text></Pressable>)}
  </View>;
  const controls = <View style={styles.controls}>
    {switcher}
    <View style={styles.bar}>
      <Pressable testID="discover-filters-toggle" accessibilityRole="button" accessibilityLabel={`Filtri${filterCount(state) ? `, ${filterCount(state)} aktivnih` : ''}`}
        accessibilityState={{expanded: panel === 'filters'}} onPress={() => setPanel(panel === 'filters' ? null : 'filters')} style={[styles.barButton, panel === 'filters' && styles.barButtonOn]}>
        <Icon name="tune-variant" size={18} color={colors.primary} /><Text style={styles.barText}>Filtri</Text>
        {filterCount(state) > 0 && <View style={styles.count}><Text style={styles.countText}>{filterCount(state)}</Text></View>}
      </Pressable>
      <Pressable testID="discover-sort-toggle" accessibilityRole="button" accessibilityLabel={`Razvrsti: ${sortLabel}`}
        accessibilityState={{expanded: panel === 'sort'}} onPress={() => setPanel(panel === 'sort' ? null : 'sort')} style={[styles.barButton, panel === 'sort' && styles.barButtonOn]}>
        <Icon name="sort" size={18} color={colors.primary} /><Text style={styles.barText}>{sortLabel}</Text>
      </Pressable>
      <Pressable testID="discover-near-toggle" accessibilityRole="button" accessibilityLabel={state.near ? 'Blizu mene: vklopljeno' : 'Blizu mene'} accessibilityState={{selected: !!state.near, busy: locating}}
        disabled={locating} onPress={() => { void toggleNear(); }} style={[styles.barButton, !!state.near && styles.barButtonOn]}>
        {locating ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="crosshairs-gps" size={18} color={colors.primary} />}<Text style={styles.barText}>Blizu mene</Text></Pressable>
    </View>
    {locationError && <View testID="discover-location-error" style={styles.locationError}><InlineStatus kind="error" message={LOCATION_TEXT[locationError]} />
      {(locationError === 'blocked' || locationError === 'services_off') && <Button title="Odpri nastavitve" variant="secondary" onPress={() => { void openSettings(); }} />}</View>}
    {panel === 'sort' && <View testID="discover-sort-panel" style={styles.panel}><View style={styles.chips}>
      {SORTS.filter(s => s.id !== 'nearest' || state.near).map(s => <Chip key={s.id} label={s.label} selected={state.sort === s.id} onPress={() => { set({sort: s.id}); setPanel(null); }} />)}</View></View>}
    {panel === 'filters' && <View testID="discover-filters-panel" style={styles.panel}>
      {areas.length > 1 && <Group title="Območje">{areas.map(area => <Chip key={area} label={HIKING_AREA_LABELS[area].name} selected={state.areas.includes(area)} onPress={() => set({areas: toggle(state.areas, area)})} />)}</Group>}
      <Group title="Zahtevnost (po oznakah OpenStreetMap)">{LEVELS.map(l => <Chip key={l.id} label={l.label} selected={state.levels.includes(l.id)} onPress={() => set({levels: toggle(state.levels, l.id)})} />)}</Group>
      <Group title="Dolžina">{LENGTH_BANDS.map(b => <Chip key={b.id} label={b.label} selected={state.length === b.id} onPress={() => { const {customLength: _c, ...rest} = state; setState({...rest, length: state.length === b.id ? null : b.id}); }} />)}</Group>
      <Group title="Izmerjen vzpon">{ASCENT_BANDS.map(b => <Chip key={b.id} label={b.label} selected={state.ascent === b.id} onPress={() => { const {customAscent: _c, ...rest} = state; setState({...rest, ascent: state.ascent === b.id ? null : b.id}); }} />)}</Group>
      <Group title="Cilj">{DESTINATIONS.map(k => <Chip key={k} label={DESTINATION_LABEL[k]} selected={state.destinations.includes(k)} onPress={() => set({destinations: toggle(state.destinations, k)})} />)}</Group>
      {state.near && <Group title="Polmer okoli tebe">{NEAR_RADII_KM.map(km => <Chip key={km} label={`${km} km`} selected={state.nearKm === km} onPress={() => set({nearKm: km})} />)}</Group>}
      <Group title="Drugo">
        <Chip label="Krožne poti" selected={state.loop} onPress={() => set({loop: !state.loop})} />
        {region && <Chip label={REGION_CHIP} selected={state.myRegion} onPress={() => set({myRegion: !state.myRegion})} />}
        <Chip label="Pokaži tudi poti, ki čakajo na pregled" selected={state.showHeld} onPress={() => set({showHeld: !state.showHeld})} />
      </Group>
      {chips.length > 0 && <Button title="Počisti filtre" variant="ghost" onPress={() => { setState(current => ({...emptyFilters(), text: current.text, sort: current.sort})); }} />}
    </View>}
    {chips.length > 0 && panel !== 'filters' && <View testID="discover-active-chips" style={styles.chips}>
      {chips.map(chip => <Pressable key={chip.key} accessibilityRole="button" accessibilityLabel={`Odstrani filter: ${chip.label}`} onPress={() => setState(chip.clear)} style={styles.activeChip}>
        <Text style={styles.activeChipText}>{chip.label}</Text><Icon name="close" size={14} color={colors.primary} /></Pressable>)}
    </View>}
  </View>;
  const info = <View style={styles.info}>
    {note && <Text testID="discover-note" accessibilityLiveRegion="polite" style={typography.caption}>{note}</Text>}
    {ready && <Text testID="discover-count" accessibilityLiveRegion="polite" style={styles.count2}>{result.total} {result.total === 1 ? 'pot' : 'poti'}</Text>}
    {ready && (result.excludedUnknown.ascent > 0) && <Text testID="discover-excluded" style={typography.caption}>
      {result.excludedUnknown.ascent} {result.excludedUnknown.ascent === 1 ? 'pot' : 'poti'} brez izmerjenih višin ni prikazanih, ker filtriraš po vzponu.</Text>}
    {ready && <Text style={typography.caption}>Poti iz OpenStreetMap, ki jih še nihče ni ročno pregledal. Časa hoje ne prikazujemo.</Text>}
  </View>;
  const header = <View>{controls}{info}</View>;

  return <View testID="discover-root" style={styles.root}>
    <ForestHeader style={[styles.header, {paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right)}]}>
      <View style={styles.titleRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nazaj na prejšnji zaslon" onPress={onBack} style={styles.back}><Icon name="chevron-left" size={28} color={colors.onForest} /></Pressable>
        <Text accessibilityRole="header" style={styles.title}>Raziskuj</Text>
      </View>
      <View style={styles.search}>
        <Icon name="magnify" size={22} color={colors.text} />
        <TextInput accessibilityLabel="Išči po katalogu poti" placeholder="Vrh, koča, kraj ali društvo" placeholderTextColor={colors.muted} selectionColor={colors.primary}
          value={state.text} onChangeText={text => set({text})} autoCorrect={false} autoCapitalize="none" returnKeyType="search" onSubmitEditing={Keyboard.dismiss} style={styles.searchInput} />
        {state.text.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Počisti iskanje" onPress={() => set({text: ''})} style={styles.clear}><Icon name="close" size={20} /></Pressable>}
      </View>
    </ForestHeader>
    {mode === 'map' && ready ? <View style={styles.mapMode}>
      <ScrollView style={styles.mapControls} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap: 8}}>{controls}
        {ready && <Text testID="discover-count" accessibilityLiveRegion="polite" style={styles.count2}>{result.total} {result.total === 1 ? 'pot' : 'poti'} na zemljevidu</Text>}
        {note && <Text testID="discover-note" style={typography.caption}>{note}</Text>}
        {cat.freshness === 'stale' && <Text testID="discover-map-offline" style={typography.caption}>Brez povezave podlaga zemljevida morda ni na voljo; poti in oznake so iz naprave.</Text>}
      </ScrollView>
      <DiscoverMap routes={result.routes} suggested={suggested} selectedId={selected?.id ?? null} region={mapRegion} fitKey={fitKey} user={state.near ?? null} userRadiusKm={state.nearKm}
        active={active} onRegion={setMapRegion} onSelect={setSelectedId}
        preview={selected ? {route: selected, reason: mapReasons.get(selected.id), favorite: favorites.ids.includes(selected.id), favoritesBusy: !favorites.ready || favorites.busy,
          distanceLabel: distanceTo(selected), onOpen: onSelectCatalogue, onToggleFavorite: favorites.toggle, onClose: () => setSelectedId(null)} : null} />
    </View> : <FlatList testID="discover-list" data={ready ? result.routes : []} keyExtractor={route => route.id} ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={8} windowSize={7}
      contentContainerStyle={[styles.list, {paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right), paddingBottom: spacing.xxl}]}
      ItemSeparatorComponent={() => <View style={{height: 10}} />}
      renderItem={({item}) => <RouteRow route={item} onSelect={onSelectCatalogue} reason={reasons?.get(item.id)} distanceLabel={distanceTo(item)} favorite={favorites.ids.includes(item.id)}
        favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />}
      ListEmptyComponent={<View testID="discover-empty" style={styles.empty}>
        {cat.status === 'loading' ? <InlineStatus kind="loading" message="Nalagam katalog poti…" />
          : !ready ? <><Icon name="cloud-off-outline" size={36} /><Text style={typography.heading}>Katalog ni na voljo</Text>
            <Text style={[typography.body, {textAlign: 'center'}]}>Povezava manjka in v napravi še ni shranjenega kataloga. Štiri poti na domu delujejo brez povezave.</Text>
            <Button title="Poskusi znova" icon="refresh" busy={cat.refreshing} onPress={() => { void cat.refresh(); }} /></>
            : <><Icon name="map-search-outline" size={36} /><Text style={typography.heading}>Ni najdenih poti.</Text>
              <Text style={[typography.body, {textAlign: 'center'}]}>Poskusi z drugim iskalnim izrazom ali odstrani kakšen filter.</Text>
              {(chips.length > 0 || state.text) && <Button title="Počisti vse" variant="secondary" onPress={() => setState(emptyFilters())} />}</>}
      </View>} />}
  </View>;
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  header: {paddingTop: 6, paddingBottom: 14, gap: 10},
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: 4}, back: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  title: {fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7, color: colors.onForest},
  search: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, borderRadius: 30, backgroundColor: '#fafbf8', minHeight: 48},
  searchInput: {fontSize: 14, lineHeight: 20, minHeight: 48, paddingVertical: 12, paddingHorizontal: 0, flex: 1, color: colors.text}, clear: {minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center'},
  list: {paddingTop: 12, flexGrow: 1}, controls: {gap: 10, paddingBottom: 12},
  bar: {flexDirection: 'row', gap: 8}, barButton: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider},
  barButtonOn: {backgroundColor: colors.soft, borderColor: colors.leaf}, barText: {fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primary},
  count: {minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5}, countText: {fontSize: 11, fontWeight: '800', color: colors.onForest},
  panel: {gap: 14, padding: spacing.md, borderRadius: radii.control + 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider},
  group: {gap: 6}, groupTitle: {...typography.overline, color: colors.leaf}, chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.divider},
  chipOn: {backgroundColor: colors.primary, borderColor: colors.primary}, chipText: {fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.text}, chipTextOn: {color: colors.onForest},
  activeChip: {minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.soft},
  activeChipText: {fontSize: 12, lineHeight: 17, fontWeight: '700', color: colors.primary}, count2: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.forest},
  info: {gap: 10, paddingBottom: 4}, mapMode: {flex: 1}, mapControls: {flexGrow: 0, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, backgroundColor: colors.canvas, maxHeight: '55%'},
  locationError: {gap: 8},
  switch: {flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: colors.soft, alignSelf: 'flex-start'},
  switchItem: {minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 22}, switchOn: {backgroundColor: colors.primary},
  switchText: {fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primary}, switchTextOn: {color: colors.onForest},
  empty: {paddingVertical: 36, alignItems: 'center', gap: 10},
});
