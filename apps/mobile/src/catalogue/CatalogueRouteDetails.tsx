import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CatalogueError, type RouteResult } from '@walkie/shared';
import { CatalogueRouteDetailsScreen } from '../screens/CatalogueRouteDetailsScreen';
import { Button, Icon, InlineStatus } from '../components/ui';
import { colors, spacing, typography } from '../theme';
import { useCatalogue } from './CatalogueProvider';

// F6C C3: loads one catalogue route (cache first, then the network, always verified by the shared client) and shows it.
// The states are explicit: loading, needs a connection, no longer in the catalogue, failed.
type State = {kind: 'loading'} | {kind: 'ready'; result: RouteResult} | {kind: 'error'; code: string};

export function CatalogueRouteDetails({routeId, active = true, onBack, onView3D, onPlan, onLoaded}: {
  routeId: string; active?: boolean; onBack: () => void; onView3D: () => void; onPlan?: () => void; onLoaded?: (result: RouteResult) => void;
}) {
  const catalogue = useCatalogue();
  const [state, setState] = useState<State>({kind: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const ready = catalogue.status !== 'loading';
  const load = useCallback(() => setAttempt(count => count + 1), []);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setState({kind: 'loading'});
    catalogue.getRoute(routeId).then(result => { if (live) { setState({kind: 'ready', result}); onLoaded?.(result); } },
      (error: unknown) => { if (live) setState({kind: 'error', code: error instanceof CatalogueError ? error.code : 'NETWORK'}); });
    return () => { live = false; };
  }, [routeId, attempt, ready]);
  if (state.kind === 'ready') return <CatalogueRouteDetailsScreen detail={state.result.detail} source={state.result.source} outdated={state.result.outdated}
    active={active} onBack={onBack} onView3D={onView3D} {...(onPlan ? {onPlan} : {})} />;
  const gone = state.kind === 'error' && state.code === 'NOT_FOUND';
  const needsConnection = state.kind === 'error' && (state.code === 'NEEDS_CONNECTION' || state.code === 'NETWORK' || state.code === 'TIMEOUT');
  return <View testID="catalogue-details-state" style={styles.root}>
    {state.kind === 'loading' || (!ready && catalogue.status === 'loading') ? <><ActivityIndicator color={colors.primary} />
      <InlineStatus kind="loading" message="Nalagam pot iz kataloga…" /></> : <>
      <Icon name={gone ? 'map-search-outline' : 'cloud-off-outline'} size={42} />
      <Text accessibilityRole="header" style={typography.title}>{gone ? 'Ta pot ni več v katalogu' : needsConnection ? 'Pot potrebuje povezavo' : 'Poti ni mogoče odpreti'}</Text>
      <Text style={typography.body}>{gone ? 'Če si jo shranil med priljubljene, ostane shranjena, dokler je ne odstraniš.'
        : needsConnection ? 'Te poti še nisi odprl, zato je v napravi še ni. Poveži se in poskusi znova; potem bo delovala tudi brez povezave.'
          : 'Zapis poti ni prestal preverjanja. Poskusi znova.'}</Text>
      {!gone && <Button title="Poskusi znova" icon="refresh" onPress={() => { void catalogue.refresh().finally(load); }} />}</>}
    <Button title="Nazaj na prejšnji zaslon" icon="arrow-left" variant={state.kind === 'loading' ? 'ghost' : 'secondary'} onPress={onBack} />
  </View>;
}
const styles = StyleSheet.create({root: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas}});
