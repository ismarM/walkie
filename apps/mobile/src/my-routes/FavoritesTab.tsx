import { StyleSheet } from 'react-native';
import { listedCatalogueRoute, listedPhotoRoute } from '@walkie/shared';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { ListedRouteRow } from '../components/ListedRoute';
import { Card } from '../components/ui';
import { isCatalogueRouteId } from '../favorites';
import { useSharedFavorites } from '../FavoritesProvider';
import { homeRoutes } from '../home-routes';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing } from '../theme';
import { EmptyState, IconAction, LoadingState, Problem, RouteRow, Thumb } from './parts';

/** UI1 §3.4 "Shranjene": favourites in their stored order. A route that is gone stays listed and can be removed. */
export function FavoritesTab({onOpenRoute, onOpenCatalogue, onFind}: {onOpenRoute: (id: string) => void; onOpenCatalogue: (id: string) => void; onFind: () => void}) {
  const favorites = useSharedFavorites();
  const catalogue = useCatalogue();
  const heart = (id: string, name: string) => <IconAction icon="heart" label={t.removeSaved(name)} color={colors.route} disabled={!favorites.ready || favorites.busy} onPress={() => favorites.toggle(id)} />;
  function row(id: string, index: number) {
    const published = homeRoutes.find(route => route.id === id), summary = isCatalogueRouteId(id) ? catalogue.summary(id) : null;
    const route = published ? listedPhotoRoute(published) : summary ? listedCatalogueRoute(summary) : null;
    if (route) return <ListedRouteRow key={id} testID={`saved-route-${id}`} first={index === 0} route={route} favorite favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle}
      onOpen={() => published ? onOpenRoute(id) : onOpenCatalogue(id)} />;
    const gone = catalogue.status === 'ready', title = gone ? t.withdrawn : t.notLoaded;
    return <RouteRow key={id} testID={`saved-route-${id}`} first={index === 0} thumb={<Thumb icon={gone ? 'map-search-outline' : 'cloud-off-outline'} />} title={title} note={gone ? t.withdrawnNote : t.notLoadedNote} label={title} action={heart(id, title)} />;
  }
  return <>
    {favorites.error && <Problem message={favorites.error} busy={favorites.busy} onRetry={favorites.retry} />}
    {favorites.ids.length > 0 ? <Card style={styles.list}>{favorites.ids.map(row)}</Card>
      : favorites.ready && favorites.synced ? <EmptyState icon="heart-outline" text={t.emptySaved} onFind={onFind} />
        : favorites.error ? null : <LoadingState text={t.loadingSaved} />}
  </>;
}
const styles = StyleSheet.create({list: {paddingVertical: spacing.xs, paddingRight: spacing.sm, gap: 0}});
