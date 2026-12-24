import { StyleSheet } from 'react-native';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { measuredFigures } from '../catalogue/catalogue-format';
import { Card } from '../components/ui';
import { isCatalogueRouteId } from '../favorites';
import { useSharedFavorites } from '../FavoritesProvider';
import { homeRoutes, publishedRouteSummary } from '../home-routes';
import { routePhoto } from '../route-photos';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing } from '../theme';
import { EmptyState, IconAction, LoadingState, Problem, RouteRow, Thumb } from './parts';

/** UI1 §3.4 "Shranjene": favourites in their stored order. A route that is gone stays listed and can be removed. */
export function FavoritesTab({onOpenRoute, onOpenCatalogue, onFind}: {onOpenRoute: (id: string) => void; onOpenCatalogue: (id: string) => void; onFind: () => void}) {
  const favorites = useSharedFavorites();
  const catalogue = useCatalogue();
  const heart = (id: string, name: string) => <IconAction icon="heart" label={t.removeSaved(name)} color={colors.route} disabled={!favorites.ready || favorites.busy} onPress={() => favorites.toggle(id)} />;
  function row(id: string, index: number) {
    const shared = {key: id, testID: `saved-route-${id}`, first: index === 0};
    const {key, ...rest} = shared;
    const published = homeRoutes.find(route => route.id === id);
    if (published) return <RouteRow key={key} {...rest} thumb={<Thumb photo={routePhoto(id)} />} title={published.name} figures={publishedRouteSummary(published)}
      label={t.details(published.name)} spoken={publishedRouteSummary(published)} onPress={() => onOpenRoute(id)} action={heart(id, published.name)} />;
    const route = isCatalogueRouteId(id) ? catalogue.summary(id) : null;
    if (route) {
      const figures = measuredFigures(route).filter(figure => figure.key === 'distance' || figure.key === 'ascent');
      return <RouteRow key={key} {...rest} thumb={<Thumb line={route.overview} />} title={route.name} figures={figures.map(figure => figure.value).join(' · ')} unreviewed
        label={t.details(route.name)} spoken={[...figures.map(figure => `${figure.label}: ${figure.value}`), 'Nepregledano'].join('. ')} onPress={() => onOpenCatalogue(id)} action={heart(id, route.name)} />;
    }
    const gone = catalogue.status === 'ready', title = gone ? t.withdrawn : t.notLoaded;
    return <RouteRow key={key} {...rest} thumb={<Thumb icon={gone ? 'map-search-outline' : 'cloud-off-outline'} />} title={title} note={gone ? t.withdrawnNote : t.notLoadedNote} label={title} action={heart(id, title)} />;
  }
  return <>
    {favorites.error && <Problem message={favorites.error} busy={favorites.busy} onRetry={favorites.retry} />}
    {favorites.ids.length > 0 ? <Card style={styles.list}>{favorites.ids.map(row)}</Card>
      : favorites.ready && favorites.synced ? <EmptyState icon="heart-outline" text={t.emptySaved} onFind={onFind} />
        : favorites.error ? null : <LoadingState text={t.loadingSaved} />}
  </>;
}
const styles = StyleSheet.create({list: {paddingVertical: spacing.xs, paddingRight: spacing.sm, gap: 0}});
