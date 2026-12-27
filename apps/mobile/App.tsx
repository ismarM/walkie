import { MyRoutesScreen } from './src/my-routes/MyRoutesScreen';
import { NextPlanCard } from './src/my-routes/NextPlanCard';
import type { OpenPlanProps } from './src/my-routes/stored-plans';
import { PlansStoreProvider, usePlansStore } from './src/saved/PlansStoreProvider';
import { NewRouteScreen } from './src/screens/NewRouteScreen';
import { useRouteDraft, type RouteDraftSession } from './src/use-route-draft';
import { newRouteStrings } from './src/strings';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import { PackingProgressProvider } from './src/packing-progress';
import { AuthLoading } from './src/auth/AuthLoading';
import { AuthScreen } from './src/auth/AuthScreens';
import { DeletionScreen } from './src/account/DeletionScreen';
import { ProfileScreen } from './src/profile/ProfileScreen';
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
import { PhotoRouteDetails } from './src/catalogue/PhotoRouteDetails';
import { resolveRouteDetails, supportedPreset } from './src/route-details';
import { cachedRoutePreview } from './src/use-route-preview';
import { verifiedTrail } from '@walkie/shared';
import { NavigationPreviewScreen } from './src/screens/NavigationPreviewScreen';
import { HomeNavigation } from './src/components/HomeNavigation';
import { ScreenHost } from './src/components/ScreenHost';
import { FavoritesProvider } from './src/FavoritesProvider';
import { CreatePreparation } from './src/preparation/OrsPreparation';
import { TrailPreparation } from './src/trail/TrailPreparation';
import { useTrailPlan } from './src/trail/use-trail-plan';
import { buildCatalogueTrailRoute } from '@walkie/shared';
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
  // UI7 §6: the app is closed while the account is deleted, so nothing can write its data again.
  if (auth.deletion) return <DeletionScreen />;
  if (!auth.user) return <AuthScreen />;
  // Keyed by account: switching accounts remounts every session, including the Create draft.
  // F5P: the hiker profile (with "Kako hodiš?" the first time) is per account too; it never blocks the app on errors.
  return <HikerProfileProvider key={auth.user.uid} uid={auth.user.uid}>
    <ProfileGate>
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
  const draft = useRouteDraft();
  const currentDraft = useRef(draft.draft); currentDraft.current = draft.draft;
  const trail = useTrailPlan();
  const [trailVisited, setTrailVisited] = useState(false);
  const lastTrail = useRef<string | null>(null);
  // UI2: a stored plan opened from "Moje poti" goes to "Priprava" once its session has taken it over.
  const [opening, setOpening] = useState(false);
  const plansStore = usePlansStore();
  // UI1: "Moje poti" keeps its tab while the app runs.
  const myRoutesTab = useRef<MyRoutesTab | null>(null);
  const hike = useHike();
  const [newRouteVisited, setNewRouteVisited] = useState(false);
  const [catalogueVisited, setCatalogueVisited] = useState(false);
  // UI4: "Vse poti" keeps its search, filters and map while a route's Details are open; opening it again starts anew.
  const [discoverVisited, setDiscoverVisited] = useState(false);
  const [discoverOpened, setDiscoverOpened] = useState(0);
  const discoverPreset = useRef<DiscoverPreset | undefined>(undefined);
  const insets = useSafeAreaInsets();
  const lastDetails = useRef<ScreenContracts['routeDetails'] | null>(null);
  // The catalogue route most recently opened: 3D shows exactly this line (never a different route).
  const [catalogueDetail, setCatalogueDetail] = useState<RouteDetail | null>(null);
  return <NavigationContainer>
    <WalkieNavigator>{({route, open, back}) => {
      const screen = route.name;
      if (route.name === 'routeDetails') lastDetails.current = route.params;
      if (route.name === 'savedPlans') myRoutesTab.current = route.params?.tab ?? myRoutesTab.current ?? 'plans';
      const detailsParams = lastDetails.current;
      const Details = detailsParams?.source === 'server' ? RemoteRouteDetails : PhotoRouteDetails;
      const preparing = route.name === 'preparation' ? route.params : null;
      if (preparing?.plan === 'trail') lastTrail.current = preparing.routeId;
      function openTrail(routeId: string) { setTrailVisited(true); open({name: 'preparation', params: {plan: 'trail', routeId}}); }
      // "Spremeni potek": the trail's start, stops and end become the points of "Nova pot" (ORS). The trail plan itself stays until it is saved.
      function changeRoute() {
        const built = trail.draft ? buildCatalogueTrailRoute({copy: trail.draft.copy, direction: 'one-way', stops: trail.draft.stops, includeHighest: false, validated: false}) : null;
        if (!built?.ok) return;
        const points = built.plan.route.waypoints.map(({latitude, longitude}) => ({latitude, longitude}));
        replaceDraft(() => { draft.start({points}); openNewRoute(); });
      }
      // F7: a plan waits in the start sheet; nothing tracks until the explicit start there. One hike at a time.
      function startHike(source: HikeSource | null) {
        if (!source) { Alert.alert(hikeStrings.cannotStart); return; }
        if (hike.snapshot.phase !== 'none') { Alert.alert('Pohod je že v teku', 'Najprej ga zaključite ali zavrzite.'); open({name: 'hike', params: undefined}); return; }
        hike.prepare(source); open({name: 'hike', params: undefined});
      }
      function openDiscover(preset?: DiscoverPreset) { discoverPreset.current = preset; setDiscoverVisited(true); setDiscoverOpened(count => count + 1); open({name: 'discover', params: preset}); }
      function openNewRoute() { setNewRouteVisited(true); open({name: 'newRoute', params: undefined}); }
      // UI6 §5: unfinished work is replaced only after this one question; saved work never triggers it.
      // The answer counts only for the work it was asked about, so a late or second tap changes nothing.
      function replaceDraft(action: () => void) {
        if (!draft.unfinished) { action(); return; }
        const asked = draft.draft, replace = () => { if (currentDraft.current === asked) action(); };
        Alert.alert(newRouteStrings.replaceTitle, newRouteStrings.replaceBody, [{text: newRouteStrings.cancel, style: 'cancel'}, {text: newRouteStrings.replaceConfirm, style: 'destructive', onPress: replace}]);
      }
      function openMyRoutes(tab: MyRoutesTab) { open({name: 'savedPlans', params: {tab}}); }
      /** Piramida: its two sourced points with the calculation that its details show. Ojstrica: an empty map that says why (UI6 §5). */
      function planPhotoRoute(routeId: string) {
        const details = resolveRouteDetails(routeId);
        if (!details) return;
        const preset = supportedPreset(details.route);
        if (preset && draft.draft.routeId === routeId) { openNewRoute(); return; }
        replaceDraft(() => {
          draft.start(preset ? {routeId, points: [preset.start, preset.end], plan: cachedRoutePreview(routeId)?.plan ?? null} : {unmapped: details.route});
          openNewRoute();
        });
      }
      const openListed = (item: ListedRoute) => open({name: 'routeDetails', params: item.origin.kind === 'catalogue' ? {routeId: item.id, source: 'catalogue'} : {routeId: item.id}});
      const openPlan: OpenPlanProps = {createSession: draft, trailSession: trail, replaceDraft, onOpenTrail: openTrail,
        onOpenCreate: edit => { if (edit) openNewRoute(); else setOpening(true); }};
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
          : <Details key={`${detailsParams.source ?? 'bundled'}:${detailsParams.routeId}`} routeId={detailsParams.routeId} active={screen === 'routeDetails'} onBack={back}
            onView3D={() => open({name: 'navigationPreview', params: {routeId: detailsParams.routeId}})}
            // UI5 §3.3: a verified trail is planned on its own line; a route without one goes to "Nova pot".
            onPlan={() => { if (verifiedTrail(detailsParams.routeId)) openTrail(detailsParams.routeId); else planPhotoRoute(detailsParams.routeId); }} />}
        </ScreenHost>}
        {/* UI2: one "Priprava" per plan kind; each keeps its state while its plan exists. */}
        {trailVisited && lastTrail.current && <ScreenHost testID="trail-preparation-screen" active={preparing?.plan === 'trail'}>
          <TrailPreparation session={trail} routeId={lastTrail.current} active={preparing?.plan === 'trail'} onBack={back} onChangeRoute={changeRoute} onStartHike={startHike} />
        </ScreenHost>}
        {newRouteVisited && <ScreenHost testID="new-route-screen" active={screen === 'newRoute'}>
          <NewRouteScreen session={draft} active={screen === 'newRoute'} onBack={back} onNext={() => open({name: 'preparation', params: {plan: 'create'}})}
            onView3D={() => open({name: 'navigationPreview', params: undefined})} />
        </ScreenHost>}
        {draft.selectedRoute && <ScreenHost testID="create-preparation-screen" active={preparing?.plan === 'create'}>
          <CreatePreparation key={draft.schedule.epoch} session={draft} store={plansStore} active={preparing?.plan === 'create'} onBack={back} onStartHike={startHike} />
        </ScreenHost>}
        {/* Every screen releases its native map while it is hidden, so only one MKMapView renders at a time. */}
        {route.name === 'navigationPreview' && <ScreenHost testID="navigation-preview-screen" active>
          <NavigationPreviewScreen {...(!route.params ? newRoute3DContent(draft)
            : isCatalogueRouteId(route.params.routeId) ? catalogue3DContent(route.params.routeId, catalogueDetail)
            : preview3DContent(route.params.routeId))} active onBack={back} />
        </ScreenHost>}
        {/* Development-only entry for the no-route preview state; "Nova pot" owns the real one. */}
        {__DEV__ && screen === 'home' &&
          <DevPreviewEntry onPress={() => open({name: 'navigationPreview', params: undefined})} />}
        <PreparationRouteGuard valid={preparing?.plan === 'create' ? draft.selectedRoute !== null : true} onInvalid={openNewRoute} />
        <OpenWhenReady ready={opening} onOpen={() => { setOpening(false); if (draft.selectedRoute) open({name: 'preparation', params: {plan: 'create'}}); else openNewRoute(); }} />
        {screen === 'profile' && <ProfileScreen onBrowseRemote={() => {setCatalogueVisited(true); open({name: 'catalogue', params: undefined});}} />}
        {myRoutesTab.current && <ScreenHost testID="saved-plans-screen" active={screen === 'savedPlans'}>
          <MyRoutesScreen active={screen === 'savedPlans'} tab={myRoutesTab.current} onTab={openMyRoutes} onNewRoute={() => { if (!draft.unfinished) draft.start(); openNewRoute(); }} onFind={() => openDiscover()}
            {...openPlan} onStartHike={startHike}
            onOpenRoute={routeId => open({name: 'routeDetails', params: {routeId}})} onOpenCatalogue={routeId => open({name: 'routeDetails', params: {routeId, source: 'catalogue'}})} />
        </ScreenHost>}
        {/* The hike screen owns its native map; the planning map is released while it is active (one MKMapView at a time). */}
        <ScreenHost testID="hike-screen" active={screen === 'hike'}>
          <HikeScreen active={screen === 'hike'} onBack={() => open({name: 'home', params: undefined})} />
        </ScreenHost>
        {/* Details and "Nova pot" have their own button at the bottom (UI5 §3.1, UI6 §3.1). */}
        {screen !== 'hike' && screen !== 'routeDetails' && screen !== 'newRoute' && <HomeNavigation screen={screen} onNavigate={next => open({name: next, params: undefined})} />}
      </View>;
    }}</WalkieNavigator>
  </NavigationContainer>;
}

// Resolves what the 3D preview shows without ever switching to a different route:
// a route with a verified trail shows that trail (F6), any other photo route the automatic calculation that its Details show; no fallback to unrelated session plans.
function preview3DContent(routeId: string) {
  const name = resolveRouteDetails(routeId)?.route.name ?? null;
  // F6: a route with a verified trail always previews that trail, never a calculation.
  const trail = verifiedTrail(routeId);
  if (trail) return {plan: null, trail, routeName: name, subtitle: 'Preverjena trasa · OpenStreetMap'};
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
function newRoute3DContent(draft: RouteDraftSession) {
  const result = draft.result;
  return {plan: result?.plan ?? null, routeName: draft.name,
    subtitle: result ? newRouteStrings.preview3D : undefined, viaPoints: result?.request.via ?? [], pace: draft.schedule.state.pace};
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
/** Runs in the commit in which the session already holds the restored plan. */
function OpenWhenReady({ready, onOpen}: {ready: boolean; onOpen: () => void}) {
  useEffect(() => { if (ready) onOpen(); }, [ready]);
  return null;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  devEntry: {position: 'absolute', right: spacing.lg, paddingHorizontal: spacing.sm, paddingVertical: 5,
    borderRadius: 999, backgroundColor: 'rgba(25,61,41,0.55)', borderWidth: 1, borderColor: colors.glassLine},
  devEntryText: {fontSize: 11, fontWeight: '800', color: colors.onForest},
});
