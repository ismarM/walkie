import type { HomeRoute } from '@walkie/shared';
import type { RouteMapState } from '../components/RouteMapCard';
import { resolveRouteDetails } from '../route-details';
import { calculatedLine, photoRouteInfo } from '../route-info';
import { RouteDetailsMessage, RouteDetailsScreen } from '../screens/RouteDetailsScreen';
import { detailsStrings as t } from '../strings';
import { useRoutePreview } from '../use-route-preview';

export type RouteDetailsActions = {active?: boolean; onBack: () => void; onView3D: () => void; onPlan: () => void};

/** UI5: a photo route. Its data is in the app; only Piramida, which has no line of its own, asks for a calculation. */
export function PhotoRouteDetails({routeId, route: supplied, ...actions}: RouteDetailsActions & {routeId: string; /** From gRPC; otherwise the route bundled with the app. */ route?: HomeRoute}) {
  const route = supplied ?? resolveRouteDetails(routeId)?.route;
  return route ? <Loaded route={route} {...actions} /> : <RouteDetailsMessage {...t.unknown} onBack={actions.onBack} />;
}
function Loaded({route, ...actions}: RouteDetailsActions & {route: HomeRoute}) {
  const info = photoRouteInfo(route), preview = useRoutePreview(route, !info.line);
  const map: RouteMapState = info.line ? {kind: 'line', line: info.line}
    : preview.status === 'available' && preview.routeId === route.id ? {kind: 'line', line: calculatedLine(preview.plan)}
      : preview.status === 'loading' ? {kind: 'loading', message: t.calculating}
        : preview.status === 'error' ? {kind: 'error', message: preview.message, onRetry: preview.retry} : {kind: 'none', message: t.noStart};
  return <RouteDetailsScreen info={info} map={map} {...actions} />;
}
