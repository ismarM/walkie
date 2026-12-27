import { useEffect, useState } from 'react';
import { CatalogueError, type RouteResult } from '@walkie/shared';
import type { RouteMapState } from '../components/RouteMapCard';
import { catalogueRouteInfo, summaryRouteInfo } from '../route-info';
import { RouteDetailsMessage, RouteDetailsScreen } from '../screens/RouteDetailsScreen';
import { detailsStrings as t } from '../strings';
import { useCatalogue } from './CatalogueProvider';
import type { RouteDetailsActions } from './PhotoRouteDetails';

// UI5: a catalogue route (cache first, then the network, always verified by the shared client). Until it is there, its entry in the
// list already gives the name, the figures and the warnings.
type State = {kind: 'loading'} | {kind: 'ready'; result: RouteResult} | {kind: 'error'; code: string};

export function CatalogueRouteDetails({routeId, onPlan, onLoaded, ...actions}: RouteDetailsActions & {routeId: string; onLoaded?: (result: RouteResult) => void}) {
  const catalogue = useCatalogue();
  const [state, setState] = useState<State>({kind: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const ready = catalogue.status !== 'loading';
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setState({kind: 'loading'});
    catalogue.getRoute(routeId).then(result => { if (live) { setState({kind: 'ready', result}); onLoaded?.(result); } },
      (error: unknown) => { if (live) setState({kind: 'error', code: error instanceof CatalogueError ? error.code : 'NETWORK'}); });
    return () => { live = false; };
  }, [routeId, attempt, ready]);
  const retry = () => { void catalogue.refresh().finally(() => setAttempt(count => count + 1)); };
  if (state.kind === 'ready') {
    const {detail, source, outdated} = state.result, info = catalogueRouteInfo(detail);
    return <RouteDetailsScreen info={info} map={{kind: 'line', line: info.line!}} note={outdated ? t.outdated : source === 'cache' ? t.offline : undefined} onPlan={onPlan} {...actions} />;
  }
  if (state.kind === 'error' && state.code === 'NOT_FOUND') return <RouteDetailsMessage {...t.gone} onBack={actions.onBack} />;
  if (state.kind === 'error' && !['NEEDS_CONNECTION', 'NETWORK', 'TIMEOUT', 'HTTP'].includes(state.code)) return <RouteDetailsMessage {...t.invalid} onRetry={retry} onBack={actions.onBack} />;
  const summary = catalogue.summary(routeId);
  if (!summary) return state.kind === 'loading' ? <RouteDetailsMessage loading text={t.loading} onBack={actions.onBack} />
    : <RouteDetailsMessage title={t.offlineTitle} text={t.needsConnection} onRetry={retry} onBack={actions.onBack} />;
  const map: RouteMapState = state.kind === 'loading' ? {kind: 'loading', message: t.loading} : {kind: 'error', message: t.needsConnection, onRetry: retry};
  return <RouteDetailsScreen info={summaryRouteInfo(summary)} map={map} onPlan={null} {...actions} />;
}
