import { MyRoutesScreen } from './src/my-routes/MyRoutesScreen';
import { NextPlanCard } from './src/my-routes/NextPlanCard';
import type { OpenPlanProps } from './src/my-routes/stored-plans';
import { usePlannerSave } from './src/saved/use-planner-save';
import { PlansStoreProvider, usePlansStore } from './src/saved/PlansStoreProvider';
import { CreateRouteScreen } from './src/screens/CreateRouteScreen';
import { useRouteDraft, type RouteDraftSession } from './src/use-route-draft';
import { createStrings } from './src/strings';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import { PackingProgressProvider } from './src/packing-progress';
import { AuthScreen, AuthLoading, ProfileScreen } from './src/auth/AuthScreens';
import { CatalogueScreen } from './src/catalogue/CatalogueScreen';
import { RemoteRouteDetails } from './src/catalogue/RemoteRouteDetails';
import { DiscoverScreen } from './src/screens/DiscoverScreen';
import type { DiscoverPreset } from './src/catalogue/discover-filters';
import { CatalogueProvider } from './src/catalogue/CatalogueProvider';
import { CatalogueRouteDetails } from './src/catalogue/CatalogueRouteDetails';
import { cataloguePreviewLine } from './src/catalogue/preview-line';
import { isCatalogueRouteId } from './src/favorites';
import { useSharedFavorites } from './src/FavoritesProvider';
import type { ListedRoute, RouteDetail } from '@walkie/shared';
import { HikerProfileProvider } from './src/profile/HikerProfileProvider';
import { ProfileGate } from './src/profile/ProfileGate';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from './src/screens/HomeScreen';
import { RouteDetailsScreen } from './src/screens/RouteDetailsScreen';
import { associatedRoutePlan, plannerHandoff, planningSelectionKey, resolveRouteDetails, type PlanningReference } from './src/route-details';
import { cachedRoutePreview } from './src/use-route-preview';
import { verifiedTrail } from '@walkie/shared';
import { PlannerScreen } from './src/screens/PlannerScreen';
import { NavigationPreviewScreen } from './src/screens/NavigationPreviewScreen';
import { HomeNavigation } from './src/components/HomeNavigation';
import { ScreenHost } from './src/components/ScreenHost';
import { FavoritesProvider } from './src/FavoritesProvider';
import { CreatePreparation, PlannerPreparation } from './src/preparation/OrsPreparation';
import { TrailPreparation } from './src/trail/TrailPreparation';
import { useTrailPlan } from './src/trail/use-trail-plan';
import { buildCatalogueTrailRoute } from '@walkie/shared';
import { usePlanningSession } from './src/use-planning-session';
import { HikeProvider, useHike } from './src/hike/HikeProvider';
import { HikeHomeCard, HikeScreen } from './src/hike/HikeScreen';
import { hikeStrings } from './src/hike/hike-strings';
import type { HikeSource } from '@walkie/shared';
import { WalkieNavigator } from './src/WalkieNavigator';
import type { MyRoutesTab, ScreenContracts } from './src/navigation';
import { colors, spacing } from './src/theme';

const fallbackMetrics = {frame: {x: 0, y: 0, width: 0, height: 0}, insets: {top: 0, left: 0, right: 0, bottom: 0}};

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? fallbackMetrics}>
    <StatusBar barStyle="light-content" />
    <AuthProvider><AuthGate /></AuthProvider>
  </SafeAreaProvider>;
}

export function AuthGate() {
  const auth = useAuth();
  if (auth.initializing) return <AuthLoading />;
  if (!auth.user) return <AuthScreen />;
  // Keyed by account: switching accounts remounts every session, including the Create draft.
  // F5P: the hiker profile (and first-run onboarding) is per account too; it never blocks the app on errors.
  return <HikerProfileProvider key={auth.user.uid} uid={auth.user.uid}>
    <ProfileGate displayName={auth.user.displayName}>
      <FavoritesProvider accountId={auth.user.uid}>
        <CatalogueWithFavorites><PlansStoreProvider uid={auth.user.uid}><PackingProgressProvider uid={auth.user.uid}><HikeProvider uid={auth.user.uid}><Walkie /></HikeProvider></PackingProgressProvider></PlansStoreProvider></CatalogueWithFavorites>
      </FavoritesProvider>
    </ProfileGate>
  </HikerProfileProvider>;
}

// F6C C3: the catalogue keeps favourites on the device, so it needs to know which routes are saved.
function CatalogueWithFavorites({children}: {children: React.ReactNode}) {
  const favorites = useSharedFavorites();
  return <CatalogueProvider pinned={favorites.ids.filter(isCatalogueRouteId)}>{children}</CatalogueProvider>;
}

function Walkie() {
  const session = usePlanningSession();
  const draft = useRouteDraft();
  const trail = useTrailPlan();
  const [trailVisited, setTrailVisited] = useState(false);
  const lastTrail = useRef<string | null>(null);
  // UI2: a stored plan opened from "Moje poti" goes to "Priprava" once its session has taken it over.
  const [opening, setOpening] = useState<'planner' | 'create' | null>(null);
  const plansStore = usePlansStore();
  const plannerSave = usePlannerSave(session, plansStore);
  // UI1: "Moje poti" keeps its tab while the app runs.
  const myRoutesTab = useRef<MyRoutesTab | null>(null);
  const hike = useHike();
  const [createVisited, setCreateVisited] = useState(false);
  const [catalogueVisited, setCatalogueVisited] = useState(false);
  // UI4: "Vse poti" keeps its search, filters and map while a route's Details are open; opening it again starts anew.
  const [discoverVisited, setDiscoverVisited] = useState(false);
  const [discoverOpened, setDiscoverOpened] = useState(0);
  const discoverPreset = useRef<DiscoverPreset | undefined>(undefined);
  const [plannerVisited, setPlannerVisited] = useState(false);
  // "+ Nova pot" returns to the planning workspace used last, so unfinished work is never hidden (UI1 §3.1).
  const [lastPlanning, setLastPlanning] = useState<'planner' | 'createRoute'>('createRoute');
  const insets = useSafeAreaInsets();
  const currentSession = useRef(session);
  currentSession.current = session;
  const lastDetails = useRef<ScreenContracts['routeDetails'] | null>(null);
  const currentDetailsId = useRef<string | null>(null);
  // The catalogue route most recently opened: 3D shows exactly this line (never a different route).
  const [catalogueDetail, setCatalogueDetail] = useState<RouteDetail | null>(null);
  return <NavigationContainer>
    <WalkieNavigator>{({route, open, back}) => {
      const screen = route.name;
      if (route.name === 'routeDetails') lastDetails.current = route.params;
      if (route.name === 'savedPlans') myRoutesTab.current = route.params?.tab ?? myRoutesTab.current ?? 'plans';
      const detailsParams = lastDetails.current;
      const Details = detailsParams?.source === 'server' ? RemoteRouteDetails : RouteDetailsScreen;
      currentDetailsId.current = route.name === 'routeDetails' ? route.params.routeId : null;
      const preparing = route.name === 'preparation' ? route.params : null;
      if (preparing?.plan === 'trail') lastTrail.current = preparing.routeId;
      function openTrail(routeId: string) { setTrailVisited(true); open({name: 'preparation', params: {plan: 'trail', routeId}}); }
      // "Spremeni potek": the trail's start, stops and end become the points of a Create draft (ORS). The trail plan itself stays until it is saved.
      function changeRoute() {
        const built = trail.draft ? buildCatalogueTrailRoute({copy: trail.draft.copy, direction: 'one-way', stops: trail.draft.stops, includeHighest: false, validated: false}) : null;
        if (!built?.ok) return;
        const points = built.plan.route.waypoints;
        draft.reset();
        draft.addPoint({latitude: points[0]!.latitude, longitude: points[0]!.longitude});
        draft.addPoint({latitude: points.at(-1)!.latitude, longitude: points.at(-1)!.longitude});
        for (const via of points.slice(1, -1)) draft.addPoint({latitude: via.latitude, longitude: via.longitude});
        openCreate();
      }
      // F7: a plan waits in the start sheet; nothing tracks until the explicit start there. One hike at a time.
      function startHike(source: HikeSource | null) {
        if (!source) { Alert.alert(hikeStrings.cannotStart); return; }
        if (hike.snapshot.phase !== 'none') { Alert.alert('Pohod je že v teku', 'Najprej ga zaključite ali zavrzite.'); open({name: 'hike', params: undefined}); return; }
        hike.prepare(source); open({name: 'hike', params: undefined});
      }
      function openDiscover(preset?: DiscoverPreset) { discoverPreset.current = preset; setDiscoverVisited(true); setDiscoverOpened(count => count + 1); open({name: 'discover', params: preset}); }
      function openCreate() { setCreateVisited(true); setLastPlanning('createRoute'); open({name: 'createRoute', params: undefined}); }
      function navigate(next: 'home' | 'planner' | 'profile') {
        if (next === 'planner') { setPlannerVisited(true); setLastPlanning('planner'); }
        open({name: next, params: undefined});
      }
      function openNewRoute() { if (lastPlanning === 'planner') navigate('planner'); else openCreate(); }
      function openMyRoutes(tab: MyRoutesTab) { open({name: 'savedPlans', params: {tab}}); }
      function openPlannerFromDetails(routeId: string) {
        const details = resolveRouteDetails(routeId);
        if (!details || currentDetailsId.current !== routeId) return;
        const current = currentSession.current;
        const handoff = plannerHandoff(details.route, current);
        if (handoff === 'confirm') {
          const selection = planningSelectionKey(current);
          let consumed = false;
          Alert.alert('Zamenjam izbiro poti?',
            'Izbrani točki bosta zamenjali obstoječo izbiro. Izračun in priprava se odstranita. Datum ostane enak.', [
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
      const openListed = (item: ListedRoute) => open({name: 'routeDetails', params: item.origin.kind === 'catalogue' ? {routeId: item.id, source: 'catalogue'} : {routeId: item.id}});
      const openPlan: OpenPlanProps = {session, plannerSave, createSession: draft, trailSession: trail, onOpenTrail: openTrail,
        onOpenPlanner: edit => { setLastPlanning('planner'); if (edit) navigate('planner'); else setOpening('planner'); },
        onOpenCreate: edit => { setLastPlanning('createRoute'); if (edit) openCreate(); else setOpening('create'); }};
      // UI4 §4: Home shows the active hike, otherwise the next plan.
      const hikeOnHome = ['running', 'paused', 'restorable'].includes(hike.snapshot.phase);
      return <View style={styles.root}>
        <View style={{height: insets.top, backgroundColor: colors.forest}} />
        <ScreenHost testID="home-screen" active={screen === 'home'}>
          <HomeScreen onOpenDiscover={openDiscover} onOpen={openListed} topCard={hikeOnHome ? <HikeHomeCard onOpen={() => open({name: 'hike', params: undefined})} /> : <NextPlanCard {...openPlan} />} />
        </ScreenHost>
        {discoverVisited && <ScreenHost testID="discover-screen" active={screen === 'discover'}>
          <DiscoverScreen active={screen === 'discover'} preset={discoverPreset.current} presetKey={String(discoverOpened)} onBack={back} onOpen={openListed} />
        </ScreenHost>}
        {catalogueVisited && <ScreenHost testID="catalogue-screen" active={screen === 'catalogue'}>
          <CatalogueScreen active={screen === 'catalogue'} onBack={back}
            onSelect={routeId => open({name:'routeDetails', params:{routeId, source:'server'}})} />
        </ScreenHost>}
        {detailsParams && <ScreenHost testID="route-details-screen" active={screen === 'routeDetails'}>
          {detailsParams.source === 'catalogue' ? <CatalogueRouteDetails key={`catalogue:${detailsParams.routeId}`} routeId={detailsParams.routeId} active={screen === 'routeDetails'}
            onBack={back} onLoaded={result => setCatalogueDetail(result.detail)} onPlan={() => openTrail(detailsParams.routeId)} onView3D={() => open({name: 'navigationPreview', params: {routeId: detailsParams.routeId}})} />
          : <Details key={`${detailsParams.source ?? 'bundled'}:${detailsParams.routeId}`} routeId={detailsParams.routeId} active={screen === 'routeDetails'}
            associated={associatedRoutePlan(detailsParams.routeId, session)} onBack={back}
            onView3D={() => open({name: 'navigationPreview', params: {routeId: detailsParams.routeId}})}
            onOpenPlanner={() => openPlannerFromDetails(detailsParams.routeId)} onPrepare={() => {
              const associated = associatedRoutePlan(detailsParams.routeId, currentSession.current);
              if (!associated) {openPlannerFromDetails(detailsParams.routeId); return;}
              open({name: 'preparation', params: {plan: 'planner', planRevision: associated.revision}});
            }} />}
        </ScreenHost>}
        {/* UI2: one "Priprava" per plan kind; each keeps its state while its plan exists. */}
        {trailVisited && lastTrail.current && <ScreenHost testID="trail-preparation-screen" active={preparing?.plan === 'trail'}>
          <TrailPreparation session={trail} routeId={lastTrail.current} active={preparing?.plan === 'trail'} onBack={back} onChangeRoute={changeRoute} onStartHike={startHike} />
        </ScreenHost>}
        {plannerVisited && <ScreenHost testID="planner-screen" active={screen === 'planner'}>
          <PlannerScreen session={session} save={plannerSave} active={screen === 'planner'} onStartHike={startHike}
            draftPoints={draft.draft.points.length} onResumeDraft={openCreate} suspendMap={screen === 'routeDetails' || screen === 'navigationPreview' || screen === 'createRoute' || screen === 'hike'} onPrepare={() => {
            if (session.plan && session.plannedHike) open({name: 'preparation', params: {plan: 'planner', planRevision: session.planRevision}});
          }} onView3D={() => open({name: 'navigationPreview', params: undefined})} />
        </ScreenHost>}
        {/* The Create map renders only while Create is active, so 3D and Planner never share a native map with it. */}
        {createVisited && <ScreenHost testID="create-route-screen" active={screen === 'createRoute'}>
          <CreateRouteScreen session={draft} store={plansStore} active={screen === 'createRoute'} onStartHike={startHike} onPrepare={() => open({name: 'preparation', params: {plan: 'create'}})}
            onView3D={() => { if (draft.result) open({name: 'navigationPreview', params: {source: 'createRoute'}}); }} />
        </ScreenHost>}
        {session.plan && session.plannedHike && <ScreenHost testID="preparation-screen" active={preparing?.plan === 'planner'}>
          <PlannerPreparation key={`${session.planRevision}:${session.schedule.epoch}`} session={session} plannerSave={plannerSave} active={preparing?.plan === 'planner'} onBack={back} onStartHike={startHike} />
        </ScreenHost>}
        {draft.selectedRoute && <ScreenHost testID="create-preparation-screen" active={preparing?.plan === 'create'}>
          <CreatePreparation key={draft.schedule.epoch} session={draft} store={plansStore} active={preparing?.plan === 'create'} onBack={back} onStartHike={startHike} />
        </ScreenHost>}
        {/* Preview geometry lives outside this map. Planner and Details release their
            native maps while 3D is active, so only one MKMapView renders at a time. */}
        {route.name === 'navigationPreview' && <ScreenHost testID="navigation-preview-screen" active>
          <NavigationPreviewScreen {...(route.params && 'source' in route.params ? createPreview3DContent(draft)
            : route.params?.routeId && isCatalogueRouteId(route.params.routeId) ? catalogue3DContent(route.params.routeId, catalogueDetail)
            : preview3DContent(route.params?.routeId, session))} active onBack={back} />
        </ScreenHost>}
        {/* Development-only entry for the no-route preview state; Planner owns the real one. */}
        {__DEV__ && screen === 'home' &&
          <DevPreviewEntry onPress={() => open({name: 'navigationPreview', params: undefined})} />}
        <PreparationRouteGuard valid={preparing?.plan === 'planner' ? !!session.plan && !!session.plannedHike && preparing.planRevision === session.planRevision
          : preparing?.plan === 'create' ? draft.selectedRoute !== null : true}
          onInvalid={() => { if (preparing?.plan === 'create') openCreate(); else navigate('planner'); }} />
        <OpenWhenReady plan={opening} onOpen={() => {
          setOpening(null);
          if (opening === 'planner') { if (session.plan && session.plannedHike) open({name: 'preparation', params: {plan: 'planner', planRevision: session.planRevision}}); else navigate('planner'); }
          else if (draft.selectedRoute) open({name: 'preparation', params: {plan: 'create'}}); else openCreate();
        }} />
        {screen === 'profile' && <ProfileScreen onBrowseRemote={() => {setCatalogueVisited(true); open({name: 'catalogue', params: undefined});}} />}
        {myRoutesTab.current && <ScreenHost testID="saved-plans-screen" active={screen === 'savedPlans'}>
          <MyRoutesScreen active={screen === 'savedPlans'} tab={myRoutesTab.current} onTab={openMyRoutes} onNewRoute={openNewRoute} onFind={() => openDiscover()}
            {...openPlan} onStartHike={startHike}
            onOpenRoute={routeId => open({name: 'routeDetails', params: {routeId}})} onOpenCatalogue={routeId => open({name: 'routeDetails', params: {routeId, source: 'catalogue'}})} />
        </ScreenHost>}
        {/* The hike screen owns its native map; the planning maps are released while it is active (one MKMapView at a time). */}
        <ScreenHost testID="hike-screen" active={screen === 'hike'}>
          <HikeScreen active={screen === 'hike'} onBack={() => open({name: 'home', params: undefined})} />
        </ScreenHost>
        {screen !== 'hike' && <HomeNavigation screen={screen} onNavigate={next => open({name: next, params: undefined})} />}
      </View>;
    }}</WalkieNavigator>
  </NavigationContainer>;
}

// Resolves what the 3D preview shows without ever switching to a different route:
// a specific route with a verified trail shows that trail (F6); otherwise it uses the user's own matching calculation first, then that
// route's cached automatic ORS preview; no fallback to unrelated session plans.
function preview3DContent(routeId: string | undefined, session: PlanningReference) {
  if (!routeId) {
    return {plan: session.plan, routeName: session.selectedRoute?.name ?? null, subtitle: undefined, pace: session.schedule?.state.pace ?? null};
  }
  const published = resolveRouteDetails(routeId)?.route ?? null;
  const name = published?.name ?? null;
  // F6: a route with a verified trail always previews that trail, never a calculation.
  const trail = verifiedTrail(routeId);
  if (trail) return {plan: null, trail, publishedRoute: published, routeName: name, subtitle: 'Preverjena trasa · OpenStreetMap'};
  const associated = associatedRoutePlan(routeId, session);
  if (associated) return {plan: associated.plan, routeName: name, subtitle: 'Tvoj izračun (ORS)', pace: associated.pace};
  const cached = cachedRoutePreview(routeId);
  return {plan: cached?.plan ?? null, routeName: name,
    subtitle: cached ? 'Samodejni izračunani predogled (ORS)' : undefined};
}

// F6C: a catalogue route previews its own line; if it is not the route that was opened, the screen shows its empty state.
function catalogue3DContent(routeId: string, detail: RouteDetail | null) {
  if (!detail || detail.id !== routeId) return {plan: null, routeName: null, subtitle: undefined};
  return {plan: null, routeName: detail.name, subtitle: undefined, line: cataloguePreviewLine(detail)};
}

// F3: exactly the draft's current calculation and its ordered via points. A stale
// or missing calculation shows the empty state; 3D never shows a superseded line.
function createPreview3DContent(draft: RouteDraftSession) {
  const result = draft.result;
  return {plan: result?.plan ?? null, routeName: draft.draft.origin?.name ?? createStrings.title,
    subtitle: result ? createStrings.preview3D : undefined, viaPoints: result?.request.via ?? [], pace: draft.schedule.state.pace};
}

// Development-only entry point to the 3D navigation preview; stripped from release builds.
function DevPreviewEntry({onPress}: {onPress: () => void}) {
  const insets = useSafeAreaInsets();
  return <Pressable accessibilityRole="button" accessibilityLabel="Odpri 3D predogled navigacije (razvojno)"
    onPress={onPress} style={({pressed}) => [styles.devEntry, {bottom: insets.bottom + 86}, pressed && {opacity: 0.75}]}>
    <Text style={styles.devEntryText}>3D</Text>
  </Pressable>;
}

// A removed plan cannot leave an empty preparation route active.
function PreparationRouteGuard({valid, onInvalid}: {valid: boolean; onInvalid: () => void}) {
  useEffect(() => { if (!valid) onInvalid(); }, [valid]);
  return null;
}
/** Runs in the commit in which the session already holds the restored plan, so the route gets that plan's revision. */
function OpenWhenReady({plan, onOpen}: {plan: 'planner' | 'create' | null; onOpen: () => void}) {
  useEffect(() => { if (plan) onOpen(); }, [plan]);
  return null;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  devEntry: {position: 'absolute', right: spacing.lg, paddingHorizontal: spacing.sm, paddingVertical: 5,
    borderRadius: 999, backgroundColor: 'rgba(25,61,41,0.55)', borderWidth: 1, borderColor: colors.glassLine},
  devEntryText: {fontSize: 11, fontWeight: '800', color: colors.onForest},
});
