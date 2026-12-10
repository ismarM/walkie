import { useMemo, useState } from 'react';
import { HOME_OUTSIDE, HOME_REGION_LABELS, anyRecommendationMatch, areaSummary, buildCollections, emptyAnswers, formatSlovenianNumber, hasAnyAnswer, queryCatalogue, rankCatalogue, rankHomeRoutes,
  routesInHomeRegion } from '@walkie/shared';
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterHomeRoutes, homeRoutes, missingRouteFacts, type HomeRoute } from '../home-routes';
import { createStrings, homeStrings } from '../strings';
import { colors, spacing, typography } from '../theme';
import { Button, Disclosure, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { HomeRouteCard } from '../components/HomeRouteCard';
import { useSharedFavorites } from '../FavoritesProvider';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { CatalogueRouteCard } from '../components/CatalogueRouteCard';
import { catalogueNote, HOLD_NOTE, HOLD_TEXT } from '../catalogue/catalogue-format';
import type { DiscoverPreset } from '../catalogue/discover-filters';
import { RailCard } from '../components/DiscoverCards';
import { isCatalogueRouteId } from '../favorites';

function SectionHeading({title, onShowAll}: {title: string; onShowAll: () => void}) {
  return <View style={styles.sectionHeading}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${homeStrings.showAll}: ${title}`} onPress={onShowAll} style={styles.showAll}>
      <Text style={styles.showAllText}>{homeStrings.showAll}</Text><Icon name="chevron-right" size={20} color={colors.primary} />
    </Pressable>
  </View>;
}

const SEARCH_PREVIEW = 6, PICKS = 8;

export function HomeScreen({onSelect, onSelectCatalogue, onOpenDiscover, onBrowseRemote, onCreateRoute, topCard}: {topCard?: React.ReactNode; onSelect: (route: HomeRoute) => void; onSelectCatalogue?: (id: string) => void;
  onOpenDiscover?: (preset?: DiscoverPreset) => void; onBrowseRemote?: () => void; onCreateRoute?: () => void}) {
  const [query, setQuery] = useState('');
  const [catalogue, setCatalogue] = useState<'featured' | 'all' | 'regional' | 'favorites'>('featured');
  const [linkError, setLinkError] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const favorites = useSharedFavorites();
  const stacked = width < 360 || fontScale > 1.3;
  // F5P: personal order and reasons from sourced catalogue data; nothing is hidden. No profile = editorial order.
  const hiker = useOptionalHikerProfile();
  const answers = hiker?.answers ?? emptyAnswers();
  const ranked = useMemo(() => rankHomeRoutes(homeRoutes, answers), [hiker?.profile]);
  const reasonOf = (id: string) => ranked.find(item => item.route.id === id)?.reasons[0]?.label;
  const personal = hasAnyAnswer(answers);
  const region = answers.homeRegion !== null && answers.homeRegion !== HOME_OUTSIDE ? answers.homeRegion : null;
  const inRegion = region ? routesInHomeRegion(homeRoutes, region) : [];
  // No route in the user's region → the general regional selection stays (with an honest note).
  const regionalRoutes = inRegion.length ? inRegion : homeRoutes.filter(route => route.regional);
  const regionalTitle = region && inRegion.length ? `V tvoji regiji · ${HOME_REGION_LABELS[region]}` : homeStrings.regional;
  // F6C: the downloaded catalogue. Recommendations leave out routes on hold; search and browsing show every route.
  const cat = useCatalogue();
  const catalogueReady = cat.status === 'ready' && cat.routes.length > 0;
  const picks = useMemo(() => catalogueReady ? rankCatalogue(cat.routes, answers).slice(0, PICKS) : [], [cat.routes, catalogueReady, hiker?.profile]);
  const collections = useMemo(() => catalogueReady ? buildCollections(cat.routes, answers) : [], [cat.routes, catalogueReady, hiker?.profile]);
  const areas = useMemo(() => areaSummary(cat.routes), [cat.routes]);
  const catalogueResults = useMemo(() => catalogueReady && query.trim() ? queryCatalogue(cat.routes, {text: query}).routes : [], [cat.routes, catalogueReady, query]);
  const catalogueFavorites = favorites.ids.filter(isCatalogueRouteId);
  const note = catalogueNote({status: cat.status, freshness: cat.freshness, checkedAt: cat.checkedAt, routeCount: cat.routes.length});
  const collection = catalogue === 'regional' ? regionalRoutes
    : catalogue === 'favorites' ? homeRoutes.filter(route => favorites.ids.includes(route.id)) : homeRoutes;
  const routes = filterHomeRoutes(collection, query);
  const searching = query.trim().length > 0;
  const list = catalogue !== 'featured' || searching;
  function select(route: HomeRoute) { Keyboard.dismiss(); onSelect(route); }
  function all(scope: 'all' | 'regional') { Keyboard.dismiss(); setQuery(''); setCatalogue(scope); }
  function reset() {setQuery(''); setCatalogue('featured');}
  function discover(preset?: DiscoverPreset) { Keyboard.dismiss(); onOpenDiscover?.(preset); }
  function openCatalogue(id: string) { Keyboard.dismiss(); onSelectCatalogue?.(id); }
  function catalogueCard(route: (typeof cat.routes)[number], reason?: string) {
    return <View key={route.id} style={styles.catalogueItem}>
      <CatalogueRouteCard route={route} onSelect={openCatalogue} reason={reason} favorite={favorites.ids.includes(route.id)}
        favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />
      {route.holds.length > 0 && <Text testID={`catalogue-hold-${route.id}`} style={styles.holdText}>{HOLD_TEXT[route.holds[0]!]} {HOLD_NOTE}</Text>}
    </View>;
  }
  function card(route: HomeRoute, variant: 'featured' | 'standard' | 'regional' = 'standard') {
    const reason = variant === 'regional' ? undefined : reasonOf(route.id);
    return <HomeRouteCard key={route.id} route={route} variant={variant} onSelect={select} {...(reason ? {reason} : {})}
      favorite={favorites.ids.includes(route.id)} favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />;
  }
  async function openSource(url: string) {
    setLinkError(false);
    try { await Linking.openURL(url); } catch { setLinkError(true); }
  }
  return <ScrollView testID="home-scroll" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets
    contentContainerStyle={styles.scroll}>
    <View style={styles.overscroll} />
    <ForestHeader style={[styles.header, {paddingLeft: Math.max(18, insets.left), paddingRight: Math.max(18, insets.right)}]}>
      <View style={styles.brandRow}>
        <View style={styles.brand}><Icon name="terrain" size={44} color={colors.onForest} />
          <Text accessibilityRole="header" style={styles.wordmark}>Walkie</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Prikaži priljubljene poti"
          accessibilityState={{selected: catalogue === 'favorites'}}
          onPress={() => {Keyboard.dismiss(); setQuery(''); setCatalogue('favorites');}} style={styles.favoritesFilter}>
          <Icon name="heart-outline" size={18} color={colors.onForest} />
          <Text style={styles.favoritesText}>Priljubljene</Text>
        </Pressable>
      </View>
      <View style={styles.search}>
        <Icon name="magnify" size={24} color={colors.text} />
        <TextInput accessibilityLabel={homeStrings.search} placeholder={homeStrings.searchPlaceholder}
          placeholderTextColor={colors.muted} selectionColor={colors.primary} value={query} onChangeText={setQuery}
          autoCorrect={false} autoCapitalize="none" returnKeyType="search" onSubmitEditing={Keyboard.dismiss} style={styles.searchInput} />
        {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={homeStrings.clearSearch}
          onPress={reset} style={styles.clear}><Icon name="close" size={20} /></Pressable>}
      </View>
    </ForestHeader>
    <View style={[styles.body, {paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right)}]}>
      {topCard}
      {favorites.error && <View style={styles.storageError}>
        <InlineStatus kind="error" message={favorites.error} />
        <Button title="Poskusi znova s priljubljenimi" busy={favorites.busy} variant="secondary" onPress={favorites.retry} />
      </View>}
      {/* F3 entry: a distinct "create from scratch" flow, separate from editing a published route. */}
      {onCreateRoute && <Button title={createStrings.entry} icon="map-marker-plus-outline" variant="secondary" onPress={onCreateRoute} />}
      {!list ? <>
        {card(ranked[0]!.route, 'featured')}
        <View style={styles.section}>
          <SectionHeading title={homeStrings.suggestions} onShowAll={() => all('all')} />
          {hiker && !personal && <Pressable testID="personalize-entry" accessibilityRole="button" accessibilityLabel="Prilagodi predloge sebi"
            onPress={() => hiker.openEditor({mode: 'all'})} style={styles.personalize}>
            <Icon name="tune-variant" size={18} color={colors.primary} />
            <Text style={styles.personalizeText}>Prilagodi predloge sebi</Text><Icon name="chevron-right" size={18} color={colors.primary} />
          </Pressable>}
          {personal && !anyRecommendationMatch(ranked) && <Text testID="general-suggestions" style={typography.caption}>
            Za tvoje izbire še nimamo ujemajočih se poti, zato prikazujemo splošne predloge.</Text>}
          <View testID="home-recommendations" style={[styles.grid, stacked && styles.stacked]}>
            {ranked.slice(1, 3).map(item => card(item.route))}
          </View>
        </View>
        <View style={styles.section}>
          <SectionHeading title={regionalTitle} onShowAll={() => all('regional')} />
          {region && !inRegion.length && <Text testID="region-fallback" style={typography.caption}>
            V regiji {HOME_REGION_LABELS[region]} še nimamo preverjenih poti, zato prikazujemo splošne predloge.</Text>}
          {regionalRoutes.map(route => card(route, 'regional'))}
        </View>
        {catalogueReady && onOpenDiscover && <View testID="discover-entry" style={styles.entry}>
          <View style={styles.entryHead}><Icon name="compass-outline" size={26} color={colors.primary} />
            <View style={{flex: 1}}><Text accessibilityRole="header" style={styles.entryTitle}>Raziskuj {cat.routes.length} poti</Text>
              <Text style={typography.caption}>Išči, filtriraj in razvrsti poti po vsej Sloveniji, ki jih imamo v katalogu.</Text></View></View>
          <View style={styles.areaRow}>{areas.map(item => <Pressable key={item.area} accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.count} poti`}
            onPress={() => discover({area: item.area})} style={styles.areaChip}><Text style={styles.areaName}>{item.name}</Text><Text style={styles.areaCount}>{item.count}</Text></Pressable>)}</View>
          <Button title="Odpri Raziskuj" icon="compass-outline" onPress={() => discover()} />
        </View>}
        {catalogueReady && picks.length > 0 && <View testID="catalogue-section" style={styles.section}>
          <SectionHeading title="Za tebe iz kataloga" onShowAll={() => discover()} />
          <Text testID="catalogue-unreviewed-note" style={typography.caption}>Poti iz OpenStreetMap, ki jih še nihče ni ročno pregledal.</Text>
          {note && <Text testID="catalogue-note" accessibilityLiveRegion="polite" style={typography.caption}>{note}</Text>}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="rail-for-you" contentContainerStyle={styles.rail} accessibilityLabel="Poti za tebe">
            {picks.map(item => <RailCard key={item.route.id} route={item.route} reason={item.reasons[0]?.label} onSelect={openCatalogue} favorite={favorites.ids.includes(item.route.id)}
              favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />)}
          </ScrollView>
        </View>}
        {collections.map(group => <View key={group.id} testID={`collection-${group.id}`} style={styles.section}>
          <SectionHeading title={group.title} onShowAll={() => discover({collection: group.id})} />
          <Text style={typography.caption}>{group.subtitle} · {group.total} {group.total === 1 ? 'pot' : 'poti'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail} accessibilityLabel={group.title}>
            {group.routes.map(route => <RailCard key={route.id} route={route} onSelect={openCatalogue} favorite={favorites.ids.includes(route.id)}
              favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle} />)}
          </ScrollView>
        </View>)}
        {cat.status === 'unavailable' && note && <Text testID="catalogue-note" style={typography.caption}>{note}</Text>}
      </> : <View style={styles.list}>
        <View style={styles.listHeader}><Text accessibilityRole="header" style={styles.sectionTitle}>{searching ? homeStrings.results
          : catalogue === 'favorites' ? 'Priljubljene poti' : catalogue === 'regional' ? regionalTitle : homeStrings.allRoutes}</Text>
          <Button title={homeStrings.showFeatured} variant="ghost" onPress={reset} /></View>
        {onBrowseRemote && <Button title="Poti s spleta" variant="secondary" icon="cloud-download-outline" onPress={onBrowseRemote} />}
        <Text accessibilityLiveRegion="polite" style={typography.caption}>{routes.length} / {collection.length} poti</Text>
        {catalogue === 'favorites' && !favorites.ready ? <InlineStatus kind={favorites.busy ? 'loading' : 'info'}
          message={favorites.busy ? 'Nalagam priljubljene poti…' : 'Priljubljene poti trenutno niso na voljo.'} />
          : routes.length ? <View style={[styles.grid, stacked && styles.stacked]}>
            {routes.map(route => card(route))}
          </View> : (catalogueResults.length > 0 || (catalogue === 'favorites' && catalogueFavorites.length > 0)) ? null : <View style={styles.empty}><Icon name={catalogue === 'favorites' ? 'heart-outline' : 'map-search-outline'} size={32} />
            <Text style={typography.heading}>{catalogue === 'favorites' && !searching ? 'Še nimaš priljubljenih poti.' : homeStrings.empty}</Text>
            <Text style={typography.body}>{catalogue === 'favorites' && !searching ? 'Shrani pot s pritiskom na srce ob fotografiji.' : homeStrings.emptyHint}</Text></View>}
        {catalogue !== 'favorites' && catalogueResults.length > 0 && <View testID="catalogue-results" style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Iz kataloga</Text>
          {note && <Text testID="catalogue-note" style={typography.caption}>{note}</Text>}
          <Text accessibilityLiveRegion="polite" style={typography.caption}>{catalogueResults.length} poti iz kataloga</Text>
          <View style={[styles.grid, stacked && styles.stacked]}>{catalogueResults.slice(0, SEARCH_PREVIEW).map(route => catalogueCard(route))}</View>
          {onOpenDiscover && catalogueResults.length > SEARCH_PREVIEW && <Button title={`Vseh ${catalogueResults.length} v Raziskuj`} variant="secondary" icon="compass-outline" onPress={() => discover({query})} />}
        </View>}
        {catalogue === 'favorites' && catalogueFavorites.length > 0 && <View testID="catalogue-favorites" style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Poti iz kataloga</Text>
          <View style={[styles.grid, stacked && styles.stacked]}>{catalogueFavorites.map(id => {
            const route = cat.summary(id);
            if (route) return catalogueCard(route);
            const withdrawn = cat.status === 'ready';
            return <View key={id} testID={`catalogue-missing-${id}`} style={styles.missing}>
              <Icon name={withdrawn ? 'map-search-outline' : 'cloud-off-outline'} size={22} />
              <Text style={typography.heading}>{withdrawn ? 'Ta pot ni več v katalogu' : 'Shranjena pot iz kataloga'}</Text>
              <Text style={typography.caption}>{withdrawn ? 'Priljubljena je ostala shranjena.' : 'Prikaže se, ko se katalog naloži.'}</Text>
              <Button title="Odstrani iz priljubljenih" variant="ghost" disabled={!favorites.ready || favorites.busy} onPress={() => favorites.toggle(id)} />
            </View>;
          })}</View>
        </View>}
      </View>}
      <Text style={styles.estimates}>{homeStrings.estimates}</Text>
      <Disclosure title={homeStrings.sources}>
        {homeRoutes.map(route => <View key={route.id} style={styles.credit}>
          <Text style={typography.heading}>{route.name}</Text>
          <Text style={typography.caption}>{route.itinerary}</Text>
          {missingRouteFacts(route) !== null && <Text style={typography.caption}>{missingRouteFacts(route)}</Text>}
          {route.summitMeters !== undefined && <Text style={typography.caption}>Vrh {formatSlovenianNumber(route.summitMeters)} m · nadmorska višina, ne vzpon poti.</Text>}
          <Text style={typography.caption}>Podatki: {route.source.name} · preverjeno {route.source.checked}</Text>
          <Text style={typography.caption}>Foto: {route.photo.title} · {route.photo.author} · {route.photo.license}. Prikaz je obrezan.</Text>
          {[
            {label: `Opis poti: ${route.name}`, url: route.source.url},
            {label: `Fotografija: ${route.name}`, url: route.photo.url},
            {label: `Licenca: ${route.name} · ${route.photo.license}`, url: route.photo.licenseUrl},
            ...(route.difficulty.level === 'unknown' ? [] : [{label: `Vir zahtevnosti: ${route.name}`, url: route.difficulty.sourceUrl}]),
          ].map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label} onPress={() => {void openSource(link.url);}} style={styles.link}>
            <Text style={styles.linkText}>{link.label}</Text><Icon name="open-in-new" size={16} /></Pressable>)}
        </View>)}
      </Disclosure>
      {linkError && <InlineStatus kind="error" message={homeStrings.sourceError} />}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  scroll: {flexGrow: 1, backgroundColor: colors.canvas, paddingBottom: spacing.xl},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingTop: 10, paddingBottom: 70, gap: 12},
  brandRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  brand: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 3, maxWidth: '100%', flexShrink: 1},
  wordmark: {fontSize: 30, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8, color: colors.onForest, flexShrink: 1},
  favoritesFilter: {minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, borderRadius: 24, backgroundColor: colors.glass, maxWidth: '100%', flexShrink: 1},
  favoritesText: {fontSize: 12, lineHeight: 18, color: colors.onForest, fontWeight: '600', flexShrink: 1},
  search: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6,
    borderRadius: 30, backgroundColor: '#fafbf8', minHeight: 48},
  searchInput: {fontSize: 14, lineHeight: 20, minHeight: 48, paddingVertical: 12, paddingHorizontal: 0, flex: 1, color: colors.text},
  clear: {minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center'},
  body: {marginTop: -54, gap: 14},
  storageError: {backgroundColor: colors.surface, borderRadius: 16, padding: 8, gap: 6},
  section: {gap: 6}, sectionHeading: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4},
  sectionTitle: {fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.6, color: colors.forest, flexShrink: 1},
  showAll: {minWidth: 48, minHeight: 48, flexDirection: 'row', gap: 2, alignItems: 'center', justifyContent: 'flex-end'},
  showAllText: {fontSize: 12, lineHeight: 18, fontWeight: '700', color: colors.primary},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10}, stacked: {flexDirection: 'column'},
  list: {backgroundColor: colors.canvas, borderRadius: 20, paddingTop: 14, gap: 12},
  listHeader: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between'},
  empty: {paddingVertical: 28, alignItems: 'center', gap: 8},
  personalize: {flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: 16,
    backgroundColor: colors.soft, alignSelf: 'flex-start'},
  personalizeText: {fontSize: 14, fontWeight: '700', color: colors.primary},
  entry: {gap: 12, padding: 14, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider},
  entryHead: {flexDirection: 'row', alignItems: 'center', gap: 10}, entryTitle: {fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5, color: colors.forest},
  areaRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  areaChip: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.soft},
  areaName: {fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primary}, areaCount: {fontSize: 12, fontWeight: '800', color: colors.leaf},
  rail: {gap: 10, paddingRight: 14, paddingVertical: 4},
  catalogueItem: {flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0, gap: 4},
  holdText: {fontSize: 11, lineHeight: 16, color: colors.amber, paddingHorizontal: 4},
  missing: {flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 6, padding: 12, borderRadius: 16, backgroundColor: colors.surface},
  estimates: {fontSize: 11, lineHeight: 16, color: colors.muted, paddingHorizontal: 2},
  credit: {gap: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider, paddingBottom: 12},
  link: {flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48},
  linkText: {...typography.caption, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
});
