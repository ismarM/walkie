import { useMemo, type ReactNode } from 'react';
import { emptyAnswers, listedCatalogueRoute, listedPhotoRoute, rankCatalogue, rankHomeRoutes, type ListedRoute } from '@walkie/shared';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { homeRoutes } from '../home-routes';
import { allRoutesStrings, homeStrings } from '../strings';
import { colors, spacing } from '../theme';
import { Button, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { HomeRouteCard } from '../components/HomeRouteCard';
import { ListedRouteCard } from '../components/ListedRoute';
import { useSharedFavorites } from '../FavoritesProvider';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import type { DiscoverPreset } from '../catalogue/discover-filters';

const PICKS = 6;

/** UI4 §4: search, the next hike (`topCard`), one large photo route and "Predlogi zate". Everything else is in "Vse poti". */
export function HomeScreen({topCard, onOpen, onOpenDiscover}: {topCard?: ReactNode; onOpen: (route: ListedRoute) => void; onOpenDiscover: (preset?: DiscoverPreset) => void}) {
  const insets = useSafeAreaInsets();
  const favorites = useSharedFavorites();
  // F5P: personal order and reasons from sourced data. Without a profile the editorial order stays.
  const hiker = useOptionalHikerProfile();
  const answers = useMemo(() => hiker?.answers ?? emptyAnswers(), [hiker?.profile]);
  const cat = useCatalogue();
  const [first, ...others] = useMemo(() => rankHomeRoutes(homeRoutes, answers), [answers]);
  const suggestions = useMemo(() => [
    ...others.map(({route, reasons}) => ({route: listedPhotoRoute(route), reason: reasons[0]?.label})),
    // Routes on hold are never suggested (`rankCatalogue` leaves them out).
    ...rankCatalogue(cat.routes, answers).slice(0, PICKS).map(({route, reasons}) => ({route: listedCatalogueRoute(route), reason: reasons[0]?.label})),
  ], [cat.routes, answers]);
  const heart = (id: string) => ({favorite: favorites.ids.includes(id), favoritesBusy: !favorites.ready || favorites.busy, onToggleFavorite: favorites.toggle});
  const side = {paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right)};
  return <ScrollView testID="home-scroll" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
    <View style={styles.overscroll} />
    <ForestHeader style={[styles.header, side]}>
      <View style={styles.brand}><Icon name="terrain" size={44} color={colors.onForest} /><Text accessibilityRole="header" style={styles.wordmark}>Walkie</Text></View>
      <Pressable testID="home-search" accessibilityRole="button" accessibilityLabel={homeStrings.search} onPress={() => onOpenDiscover({search: true})} style={({pressed}) => [styles.search, pressed && styles.pressed]}>
        <Icon name="magnify" size={24} color={colors.text} /><Text style={styles.searchText}>{allRoutesStrings.placeholder}</Text>
      </Pressable>
    </ForestHeader>
    <View style={styles.body}>
      <View style={[styles.top, side]}>
        {topCard}
        {favorites.error && <View style={styles.storageError}>
          <InlineStatus kind="error" message={favorites.error} />
          <Button title="Poskusi znova s priljubljenimi" busy={favorites.busy} variant="secondary" onPress={favorites.retry} />
        </View>}
        <HomeRouteCard route={first!.route} variant="featured" onSelect={route => onOpen(listedPhotoRoute(route))} {...(first!.reasons[0] ? {reason: first!.reasons[0].label} : {})} {...heart(first!.route.id)} />
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>{homeStrings.suggestions}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={allRoutesStrings.title} onPress={() => onOpenDiscover()} style={({pressed}) => [styles.all, pressed && styles.pressed]}>
            <Text style={styles.allText}>{allRoutesStrings.title}</Text><Icon name="chevron-right" size={20} /></Pressable>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="home-suggestions" contentContainerStyle={[styles.rail, side]}>
        {suggestions.map(({route, reason}) => <ListedRouteCard key={route.id} route={route} reason={reason} onOpen={onOpen} {...heart(route.id)} />)}
      </ScrollView>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  scroll: {flexGrow: 1, backgroundColor: colors.canvas, paddingBottom: spacing.xl},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingTop: 10, paddingBottom: 70, gap: 12},
  brand: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 3},
  wordmark: {fontSize: 30, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8, color: colors.onForest, flexShrink: 1},
  search: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 30, backgroundColor: '#fafbf8', minHeight: 52}, searchText: {flex: 1, fontSize: 16, lineHeight: 22, color: colors.muted},
  pressed: {opacity: 0.8},
  body: {marginTop: -54, gap: spacing.xs}, top: {gap: 14},
  storageError: {backgroundColor: colors.surface, borderRadius: 16, padding: 8, gap: 6},
  heading: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4},
  title: {fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.6, color: colors.forest, flexShrink: 1},
  all: {minHeight: 48, flexDirection: 'row', gap: 2, alignItems: 'center'}, allText: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.primary},
  // Air below the cards for their shadow; cards in one row have the same height.
  rail: {gap: 10, paddingTop: 2, paddingBottom: 14, alignItems: 'stretch'},
});
