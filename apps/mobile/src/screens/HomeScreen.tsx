import { useMemo, useState } from 'react';
import { HOME_OUTSIDE, HOME_REGION_LABELS, anyRecommendationMatch, emptyAnswers, formatSlovenianNumber, hasAnyAnswer, rankHomeRoutes,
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

function SectionHeading({title, onShowAll}: {title: string; onShowAll: () => void}) {
  return <View style={styles.sectionHeading}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${homeStrings.showAll}: ${title}`} onPress={onShowAll} style={styles.showAll}>
      <Text style={styles.showAllText}>{homeStrings.showAll}</Text><Icon name="chevron-right" size={20} color={colors.primary} />
    </Pressable>
  </View>;
}

export function HomeScreen({onSelect, onBrowseRemote, onCreateRoute}: {onSelect: (route: HomeRoute) => void; onBrowseRemote?: () => void; onCreateRoute?: () => void}) {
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
  const collection = catalogue === 'regional' ? regionalRoutes
    : catalogue === 'favorites' ? homeRoutes.filter(route => favorites.ids.includes(route.id)) : homeRoutes;
  const routes = filterHomeRoutes(collection, query);
  const searching = query.trim().length > 0;
  const list = catalogue !== 'featured' || searching;
  function select(route: HomeRoute) { Keyboard.dismiss(); onSelect(route); }
  function all(scope: 'all' | 'regional') { Keyboard.dismiss(); setQuery(''); setCatalogue(scope); }
  function reset() {setQuery(''); setCatalogue('featured');}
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
          </View> : <View style={styles.empty}><Icon name={catalogue === 'favorites' ? 'heart-outline' : 'map-search-outline'} size={32} />
            <Text style={typography.heading}>{catalogue === 'favorites' && !searching ? 'Še nimaš priljubljenih poti.' : homeStrings.empty}</Text>
            <Text style={typography.body}>{catalogue === 'favorites' && !searching ? 'Shrani pot s pritiskom na srce ob fotografiji.' : homeStrings.emptyHint}</Text></View>}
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
  estimates: {fontSize: 11, lineHeight: 16, color: colors.muted, paddingHorizontal: 2},
  credit: {gap: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider, paddingBottom: 12},
  link: {flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48},
  linkText: {...typography.caption, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
});
