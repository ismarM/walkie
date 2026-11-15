import { CatalogueScreen } from './src/catalogue/CatalogueScreen';
import { RemoteRouteDetails } from './src/catalogue/RemoteRouteDetails';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from './src/screens/HomeScreen';
import { RouteDetailsScreen } from './src/screens/RouteDetailsScreen';
import { associatedRoutePlan, plannerHandoff, planningSelectionKey, resolveRouteDetails } from './src/route-details';
import { PlannerScreen } from './src/screens/PlannerScreen';
import { NavigationPreviewScreen } from './src/screens/NavigationPreviewScreen';
import { HomeNavigation } from './src/components/HomeNavigation';
import { ScreenHost } from './src/components/ScreenHost';
import { FavoritesProvider } from './src/FavoritesProvider';
import { PreparationPanel } from './src/PreparationPanel';
import { usePlanningSession } from './src/use-planning-session';
import { WalkieNavigator } from './src/WalkieNavigator';
import { colors, spacing } from './src/theme';

const fallbackMetrics = {frame: {x: 0, y: 0, width: 0, height: 0}, insets: {top: 0, left: 0, right: 0, bottom: 0}};

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? fallbackMetrics}>
    <StatusBar barStyle="light-content" />
    <FavoritesProvider><Walkie /></FavoritesProvider>
  </SafeAreaProvider>;
}

function Walkie() {
  const session = usePlanningSession();
  const [catalogueVisited, setCatalogueVisited] = useState(false);
  const [plannerVisited, setPlannerVisited] = useState(false);
  const [previewVisited, setPreviewVisited] = useState(false);
  const insets = useSafeAreaInsets();
  const currentSession = useRef(session);
  currentSession.current = session;
  const currentDetailsId = useRef<string | null>(null);
  return <NavigationContainer>
    <WalkieNavigator>{({route, open, back}) => {
      const screen = route.name;
      const Details = route.name === 'routeDetails' && route.params.source === 'server' ? RemoteRouteDetails : RouteDetailsScreen;
      currentDetailsId.current = route.name === 'routeDetails' ? route.params.routeId : null;
      function navigate(next: 'home' | 'planner') {
        if (next === 'planner') setPlannerVisited(true);
        open({name: next, params: undefined});
      }
      function openPlannerFromDetails(routeId: string) {
        const details = resolveRouteDetails(routeId);
        if (!details || currentDetailsId.current !== routeId) return;
        const current = currentSession.current;
        const handoff = plannerHandoff(details.route, current);
        if (handoff === 'confirm') {
          const selection = planningSelectionKey(current);
          let consumed = false;
          Alert.alert('Zamenjam izbiro poti?',
            'Izbrani točki bosta zamenjali obstoječo izbiro. Izračun in AI priprava se odstranita. Datum ostane enak.', [
              {text: 'Prekliči', style: 'cancel'},
              {text: 'Zamenjaj izbiro', onPress: () => {
                if (consumed || currentDetailsId.current !== routeId) return;
                consumed = true;
                if (selection !== planningSelectionKey(currentSession.current)) {openPlannerFromDetails(routeId); return;}
                currentSession.current.selectRoute(details.route); navigate('planner');
              }},
            ]);
          return;
        }
        if (handoff === 'apply') current.selectRoute(details.route);
        else current.openManualPlanning(handoff === 'manual' ? details.route : null);
        navigate('planner');
      }
      return <View style={styles.root}>
        <View style={{height: insets.top, backgroundColor: colors.forest}} />
        <ScreenHost testID="home-screen" active={screen === 'home'}>
          <HomeScreen onBrowseRemote={() => {setCatalogueVisited(true); open({name: 'catalogue', params: undefined});}} onSelect={route => open({name: 'routeDetails', params: {routeId: route.id}})} />
        </ScreenHost>
        {catalogueVisited && <ScreenHost testID="catalogue-screen" active={screen === 'catalogue'}>
          <CatalogueScreen active={screen === 'catalogue'} onBack={() => open({name:'home', params:undefined})}
            onSelect={routeId => open({name:'routeDetails', params:{routeId, source:'server'}})} />
        </ScreenHost>}
        {route.name === 'routeDetails' && <ScreenHost testID="route-details-screen" active>
          <Details key={`${route.params.source ?? 'bundled'}:${route.params.routeId}`} routeId={route.params.routeId}
            associated={associatedRoutePlan(route.params.routeId, session)} onBack={back}
            onOpenPlanner={() => openPlannerFromDetails(route.params.routeId)} onPrepare={() => {
              const associated = associatedRoutePlan(route.params.routeId, currentSession.current);
              if (!associated) {openPlannerFromDetails(route.params.routeId); return;}
              // Keep the contextual Back destination even when entering from Details.
              navigate('planner');
              open({name: 'preparation', params: {planRevision: associated.revision}});
            }} />
        </ScreenHost>}
        {plannerVisited && <ScreenHost testID="planner-screen" active={screen === 'planner'}>
          <PlannerScreen session={session} active={screen === 'planner'} onPrepare={() => {
            if (session.plan && session.plannedHike) open({name: 'preparation', params: {planRevision: session.planRevision}});
          }} onView3D={() => {setPreviewVisited(true); open({name: 'navigationPreview', params: undefined});}} />
        </ScreenHost>}
        {session.plan && session.plannedHike && <ScreenHost testID="preparation-screen" active={screen === 'preparation'}>
          <ScrollView contentContainerStyle={{flexGrow: 1, backgroundColor: colors.canvas, paddingBottom: insets.bottom + spacing.xxl}}
            keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets>
            <View style={styles.overscroll} />
            <PreparationPanel key={session.planRevision} hike={session.plannedHike} route={session.plan.route}
              active={screen === 'preparation'} onBack={back} />
          </ScrollView>
        </ScreenHost>}
        {previewVisited && <ScreenHost testID="navigation-preview-screen" active={screen === 'navigationPreview'}>
          <NavigationPreviewScreen session={session} active={screen === 'navigationPreview'} onBack={back} />
        </ScreenHost>}
        {/* Development-only entry: the 3D navigation preview is not part of the approved navigation yet. */}
        {__DEV__ && screen !== 'navigationPreview' &&
          <DevPreviewEntry onPress={() => {setPreviewVisited(true); open({name: 'navigationPreview', params: undefined});}} />}
        <PreparationRouteGuard routeRevision={route.name === 'preparation' ? route.params.planRevision : null}
          validRevision={session.plan && session.plannedHike ? session.planRevision : null}
          onInvalid={() => navigate('planner')} />
        <HomeNavigation screen={screen} onNavigate={navigate} />
      </View>;
    }}</WalkieNavigator>
  </NavigationContainer>;
}

// Development-only entry point to the 3D navigation preview; stripped from release builds.
function DevPreviewEntry({onPress}: {onPress: () => void}) {
  const insets = useSafeAreaInsets();
  return <Pressable accessibilityRole="button" accessibilityLabel="Odpri 3D predogled navigacije (razvojno)"
    onPress={onPress} style={({pressed}) => [styles.devEntry, {bottom: insets.bottom + 86}, pressed && {opacity: 0.75}]}>
    <Text style={styles.devEntryText}>3D · dev</Text>
  </Pressable>;
}

// A removed plan cannot leave an empty preparation route active.
function PreparationRouteGuard({routeRevision, validRevision, onInvalid}: {
  routeRevision: number | null; validRevision: number | null; onInvalid: () => void;
}) {
  useEffect(() => {
    if (routeRevision !== null && routeRevision !== validRevision) onInvalid();
  }, [routeRevision, validRevision, onInvalid]);
  return null;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  devEntry: {position: 'absolute', right: spacing.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: 999, backgroundColor: colors.forest, borderWidth: 1, borderColor: colors.glassLine},
  devEntryText: {fontSize: 12, fontWeight: '800', color: colors.onForest},
});
