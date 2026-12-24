import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { areasOf, emptyAnswers, listRoutes, metersToStart, queryRoutes, SLOVENIA_REGION, type ListedRoute, type MapRegion, type RouteFilters, type RouteListQuery } from '@walkie/shared';
import { currentPoint, openSettings, type LocationFailure } from '../device-location';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { catalogueNote } from '../catalogue/catalogue-format';
import { activeChips, NO_FILTERS, type DiscoverPreset } from '../catalogue/discover-filters';
import { DiscoverMap, isMapped } from '../components/DiscoverMap';
import { FilterSheet } from '../components/FilterSheet';
import { ListedRouteRow } from '../components/ListedRoute';
import { Button, ForestHeader, Icon, InlineStatus, type IconName } from '../components/ui';
import { useSharedFavorites } from '../FavoritesProvider';
import { homeRoutes } from '../home-routes';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { allRoutesStrings as t } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';

const START: RouteListQuery = {text: '', filters: NO_FILTERS, near: null, showHeld: false};

function Pill({icon, label, text, selected, busy = false, onPress, testID}: {icon?: IconName; label: string; text: string; selected?: boolean; busy?: boolean; onPress: () => void; testID?: string}) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{busy, ...(selected === undefined ? {} : {selected})}} disabled={busy} onPress={onPress}
    style={({pressed}) => [styles.pill, selected && styles.pillOn, pressed && {opacity: 0.8}]}>
    {busy ? <ActivityIndicator size="small" color={colors.primary} /> : icon && <Icon name={icon} size={18} />}<Text style={styles.pillText}>{text}</Text>
    {!icon && <Icon name="close" size={16} />}
  </Pressable>;
}

/** UI4 "Vse poti": the photo routes and the catalogue in one list and on one map, with one search. Everything runs on the phone. */
export function DiscoverScreen({preset, presetKey, onBack, onOpen, active = true}: {
  preset?: DiscoverPreset | undefined; /** Changes each time the screen is opened anew; coming back from a route keeps it. */ presetKey: string;
  onBack: () => void; onOpen: (route: ListedRoute) => void; active?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const cat = useCatalogue();
  const favorites = useSharedFavorites();
  const hiker = useOptionalHikerProfile();
  const answers = useMemo(() => hiker?.answers ?? emptyAnswers(), [hiker?.profile]);
  const [query, setQuery] = useState<RouteListQuery>(START);
  const [filtering, setFiltering] = useState(false);
  const [mode, setMode] = useState<'list' | 'map'>('list');
  const [region, setRegion] = useState<MapRegion>(SLOVENIA_REGION);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationFailure | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null), list = useRef<FlatList<ListedRoute>>(null), framed = useRef('');
  const opened = useRef(presetKey);
  opened.current = presetKey;
  const set = (patch: Partial<RouteListQuery>) => {
    setQuery(current => ({...current, ...patch})); setSelectedId(null);
    list.current?.scrollToOffset?.({offset: 0, animated: false});
  };
  useEffect(() => {
    set(START); setMode('list'); setFiltering(false); setLocating(false); setLocationError(null); framed.current = '';
    if (preset?.search) input.current?.focus();
  }, [presetKey]);

  // The hidden screen stays mounted, so its keyboard must not stay up over the next one.
  useEffect(() => { if (!active) Keyboard.dismiss(); }, [active]);

  const ready = cat.status === 'ready';
  const all = useMemo(() => listRoutes(homeRoutes, cat.routes), [cat.routes]);
  const result = useMemo(() => queryRoutes(all, query, answers), [all, query, answers]);
  const areas = useMemo(() => areasOf(all), [all]);
  const mapped = useMemo(() => result.routes.filter(isMapped), [result]);
  const notMapped = result.routes.filter(route => !isMapped(route)).map(route => route.name);
  const fitKey = useMemo(() => `${mapped.map(route => route.id).join()}|${query.near ? `${query.near.latitude},${query.near.longitude}` : ''}`, [mapped, query.near]);
  const selected = selectedId ? mapped.find(route => route.id === selectedId) ?? null : null;
  const chips = activeChips(query.filters);
  const note = ready ? catalogueNote({status: cat.status, freshness: cat.freshness, checkedAt: cat.checkedAt, routeCount: cat.routes.length}) : null;
  const unknownIn = [query.filters.length && t.unknownLength, query.filters.ascent && t.unknownAscent].filter(Boolean).join(' ali ');

  async function toggleNear() {
    setLocationError(null);
    if (query.near) { set({near: null}); return; }
    const key = presetKey;
    setLocating(true);
    const fix = await currentPoint();   // one foreground fix, only now, only on this tap; never stored or sent
    if (opened.current !== key) return;   // the screen was opened anew in the meantime
    setLocating(false);
    if (fix.ok) set({near: {latitude: fix.point.latitude, longitude: fix.point.longitude}}); else setLocationError(fix.reason);
  }
  const open = useCallback((route: ListedRoute) => { Keyboard.dismiss(); onOpen(route); }, [onOpen]);
  const row = (route: ListedRoute, first: boolean, testID: string) => {
    const meters = query.near ? metersToStart(route, query.near) : null;
    return <ListedRouteRow testID={testID} first={first} route={route} onOpen={open} away={meters === null ? undefined : t.away(meters < 1000 ? 0 : Math.round(meters / 1000))}
      favorite={favorites.ids.includes(route.id)} favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />;
  };
  const side = {paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right)};

  // What is on the screen and what is left out: the same lines on the list and on the map.
  const info = <>
    {note && <Text testID="discover-note" accessibilityLiveRegion="polite" style={typography.caption}>{note}</Text>}
    <Text testID="discover-count" accessibilityLiveRegion="polite" style={styles.count}>{t.count(result.routes.length)}</Text>
    {result.hiddenUnknown > 0 && <Text testID="discover-excluded" style={typography.caption}>{t.hiddenUnknown(result.hiddenUnknown, unknownIn)}</Text>}
  </>;
  const catalogueState = cat.status === 'loading' ? <InlineStatus kind="loading" message={t.loading} />
    : cat.status === 'unavailable' ? <View testID="discover-offline" style={styles.state}><Text accessibilityRole="header" style={typography.heading}>{t.offline}</Text><Text style={typography.caption}>{t.offlineNote}</Text>
      <Button title={t.retry} icon="refresh" variant="secondary" busy={cat.refreshing} onPress={() => { void cat.refresh(); }} /></View>
      : cat.status === 'unconfigured' ? <Text style={typography.caption}>{t.notConfigured}</Text> : null;
  const empty = cat.status === 'loading' ? undefined : <View testID="discover-empty" style={styles.empty}><Icon name="map-search-outline" size={36} /><Text style={typography.heading}>{t.empty}</Text>
    <Button title={t.clearAll} variant="secondary" onPress={() => set(START)} /></View>;
  const heldLine = result.hiddenHeld > 0 ? <View testID="discover-held" style={styles.held}><View style={styles.heldText}><Text style={typography.heading}>{t.held(result.hiddenHeld)}</Text><Text style={typography.caption}>{t.heldNote}</Text></View>
    <Button title={t.show} label={`${t.show}: ${t.held(result.hiddenHeld)}`} variant="ghost" onPress={() => setQuery(current => ({...current, showHeld: true}))} /></View>
    : query.showHeld && !query.text.trim() ? <View testID="discover-held-shown" style={styles.held}><Text style={[typography.caption, styles.heldText]}>{t.heldShown}</Text>
      <Button title={t.hide} label={`${t.hide}: ${t.heldShown}`} variant="ghost" onPress={() => setQuery(current => ({...current, showHeld: false}))} /></View> : null;

  return <View testID="discover-root" style={styles.root}>
    <ForestHeader style={styles.header}>
      <View style={[styles.top, side]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={({pressed}) => [styles.back, pressed && {opacity: 0.8}]}><Icon name="chevron-left" size={28} color={colors.forest} /></Pressable>
        <View style={styles.search}>
          <Icon name="magnify" size={22} color={colors.text} />
          <TextInput ref={input} accessibilityLabel={t.search} placeholder={t.placeholder} placeholderTextColor={colors.muted} selectionColor={colors.primary} value={query.text} maxLength={80}
            onChangeText={text => set({text})} autoCorrect={false} autoCapitalize="none" returnKeyType="search" onSubmitEditing={Keyboard.dismiss} style={styles.input} />
          {query.text.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t.clearSearch} onPress={() => set({text: ''})} style={styles.clear}><Icon name="close" size={20} /></Pressable>}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID="discover-active-chips" contentContainerStyle={[styles.pills, side]}>
        <Pill testID="discover-filters-toggle" icon="tune-variant" text={t.filters} label={chips.length ? t.filtersChosen(chips.length) : t.filters} onPress={() => { Keyboard.dismiss(); setFiltering(true); }} />
        <Pill testID="discover-near-toggle" icon="crosshairs-gps" text={t.near} label={query.near ? t.nearOn : t.near} selected={query.near !== null} busy={locating} onPress={() => { void toggleNear(); }} />
        {chips.map(chip => <Pill key={chip.key} text={chip.label} label={t.removeFilter(chip.label)} selected onPress={() => set({filters: chip.clear(query.filters)})} />)}
      </ScrollView>
    </ForestHeader>
    {locationError && <View testID="discover-location-error" style={[styles.locationError, side]}><InlineStatus kind="error" message={t.location[locationError]} />
      {(locationError === 'blocked' || locationError === 'services_off') && <Button title={t.openSettings} variant="secondary" onPress={() => { void openSettings(); }} />}</View>}
    {mode === 'list' ? <FlatList ref={list} testID="discover-list" data={result.routes} keyExtractor={route => route.id} extraData={favorites.ids}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={10} windowSize={7}
      contentContainerStyle={[styles.list, side]}
      ListHeaderComponent={<View style={styles.info}>{info}<Text style={typography.caption}>{t.estimates}</Text></View>}
      renderItem={({item, index}) => <View style={[styles.item, index === 0 && styles.itemFirst, index === result.routes.length - 1 && styles.itemLast]}>{row(item, index === 0, `route-row-${item.id}`)}</View>}
      ListEmptyComponent={empty}
      ListFooterComponent={<View style={styles.footer}>{catalogueState}{heldLine}{ready && <Text style={typography.caption}>{t.credit}</Text>}</View>} />
      : <>
        <View testID="discover-map-info" style={[styles.mapInfo, side]}>{info}
          {notMapped.length > 0 && <Text testID="discover-not-mapped" style={typography.caption}>{t.notOnMap(notMapped.join(', '))}</Text>}
          {cat.freshness === 'stale' && <Text testID="discover-map-offline" style={typography.caption}>{t.mapOffline}</Text>}
          {ready && <Text style={typography.caption}>{t.credit}</Text>}
          {catalogueState}{result.routes.length === 0 && empty}</View>
        <DiscoverMap routes={mapped} selectedId={selected?.id ?? null} region={region} fitKey={fitKey} framed={framed} user={query.near} active={active} onRegion={setRegion} onSelect={setSelectedId}>
          {selected && <View pointerEvents="box-none" style={[styles.dock, side]}><View testID="map-preview" style={[styles.preview, elevation.floating]}>{row(selected, true, `map-row-${selected.id}`)}</View></View>}
        </DiscoverMap>
      </>}
    <View pointerEvents="box-none" style={styles.switch}>
      <Pressable testID="discover-mode" accessibilityRole="button" accessibilityLabel={mode === 'list' ? t.map : t.list} onPress={() => { Keyboard.dismiss(); setMode(mode === 'list' ? 'map' : 'list'); }}
        style={({pressed}) => [styles.switchButton, elevation.floating, pressed && {opacity: 0.85}]}>
        <Icon name={mode === 'list' ? 'map-outline' : 'format-list-bulleted'} size={20} color={colors.onForest} /><Text style={styles.switchText}>{mode === 'list' ? t.map : t.list}</Text></Pressable>
    </View>
    {filtering && active && <FilterSheet filters={query.filters} areas={areas} count={(filters: RouteFilters) => queryRoutes(all, {...query, filters}, answers).routes.length}
      onClose={() => setFiltering(false)} onApply={filters => { setFiltering(false); set({filters}); }} />}
  </View>;
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  header: {paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.sm},
  top: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  back: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  search: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: 14, paddingRight: 6, borderRadius: 24, backgroundColor: colors.surface, minHeight: 48},
  input: {flex: 1, fontSize: 16, minHeight: 48, paddingVertical: 10, paddingHorizontal: 0, color: colors.text}, clear: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  pills: {gap: spacing.sm, flexGrow: 1}, pill: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.surface},
  pillOn: {backgroundColor: colors.mint}, pillText: {fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primary},
  locationError: {gap: spacing.sm, paddingTop: spacing.md},
  // Room for the round button, so the last row and "Pokaži" are never under it.
  list: {flexGrow: 1, paddingTop: spacing.md, paddingBottom: 96}, info: {gap: spacing.xs, paddingBottom: spacing.md, paddingHorizontal: 2},
  count: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.forest},
  item: {backgroundColor: colors.surface, paddingLeft: spacing.md, paddingRight: spacing.xs}, itemFirst: {borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card}, itemLast: {borderBottomLeftRadius: radii.card, borderBottomRightRadius: radii.card},
  footer: {gap: spacing.md, paddingTop: spacing.md}, state: {gap: spacing.sm, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.surface},
  held: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, paddingLeft: spacing.lg, paddingRight: spacing.xs, borderRadius: radii.card, backgroundColor: colors.surface}, heldText: {flex: 1, gap: 2},
  empty: {paddingVertical: spacing.xl, alignItems: 'center', gap: spacing.md},
  mapInfo: {gap: spacing.xs, paddingVertical: spacing.sm, backgroundColor: colors.canvas},
  dock: {position: 'absolute', left: 0, right: 0, bottom: 84}, preview: {borderRadius: radii.card, backgroundColor: colors.surface, paddingLeft: spacing.md, paddingRight: spacing.xs},
  switch: {position: 'absolute', left: 0, right: 0, bottom: spacing.lg, alignItems: 'center'},
  switchButton: {minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, borderRadius: 26, backgroundColor: colors.primary}, switchText: {fontSize: 16, lineHeight: 21, fontWeight: '700', color: colors.onForest},
});
