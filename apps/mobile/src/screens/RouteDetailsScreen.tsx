import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Share, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, verifiedTrail } from '@walkie/shared';
import { useRoutePreview } from '../use-route-preview';
import { RoutePreviewCard, SectionTitle } from '../components/RouteDetailsSections';
import { useSharedFavorites } from '../FavoritesProvider';
import { missingRouteFacts } from '../home-routes';
import { resolveRouteDetails, type AssociatedRoutePlan, type PublishedRouteDetails } from '../route-details';
import { routePhoto } from '../route-photos';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { PublishedRouteAvailability } from '../components/PublishedRouteAvailability';
import { CalculatedRouteContext } from '../components/CalculatedRouteContext';
import { ElevationProfile, TRAIL_COPY, TrailFigures, TrailMapCard, VerifiedTrailBadge } from '../components/VerifiedTrail';
import { Button, Disclosure, Icon, InlineStatus, type IconName } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

// Published facts introduce the hike; the map owns calculated facts. Secondary
// preparation is disclosed explicitly and can only use an associated session.
export function RouteDetailsScreen({routeId, associated, onBack, onOpenPlanner, onPrepare, details: suppliedDetails, onView3D, active = true}: {
  active?: boolean; details?: PublishedRouteDetails; routeId: string; associated: AssociatedRoutePlan | null;
  onView3D?: () => void; onBack: () => void; onOpenPlanner: () => void; onPrepare: () => void;
}) {
  const details = suppliedDetails ?? resolveRouteDetails(routeId);
  const own = associated?.routeId === details?.route.id ? associated : null;
  // F6: a verified trail is bundled; its route never requests an automatic ORS preview.
  const trail = details ? verifiedTrail(details.route.id) : null;
  const preview = useRoutePreview(details?.route ?? null, !own && !trail);
  const previewPlan = own?.plan ?? (preview.status === 'available' && preview.routeId === routeId ? preview.plan : null);
  const favorites = useSharedFavorites();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  useEffect(() => { setPhotoFailed(false); setLinkError(false); setDescriptionExpanded(false); }, [routeId]);
  const {width, fontScale} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wrapMetrics = width < 375 || fontScale > 1.15;
  if (!details) return <View style={styles.unknown}>
    <Icon name="map-search-outline" size={42} />
    <Text accessibilityRole="header" style={typography.title}>Pot ni na voljo</Text>
    <Text style={typography.body}>Te poti ni v trenutnem katalogu. Vrni se in izberi drugo pot.</Text>
    <Button title="Nazaj na prejšnji zaslon" icon="arrow-left" onPress={onBack} />
  </View>;
  const {route} = details;
  const photo = routePhoto(route.id);
  const saved = favorites.ids.includes(route.id);
  const busy = !favorites.ready || favorites.busy;
  const metrics: {icon: IconName; label: string; value: string}[] = [
    {icon: 'clock-outline', label: 'Čas po viru', value: route.durationUpperSeconds === undefined ? `≈ ${formatHikingDuration(route.durationSeconds)}`
      : `≈ ${formatSlovenianNumber(route.durationSeconds / 60)}–${formatSlovenianNumber(route.durationUpperSeconds / 60)} min`},
    ...(route.distanceMeters === undefined ? [] : [{icon: 'map-marker-distance' as const, label: 'Dolžina po viru', value: formatHikingDistance(route.distanceMeters)}]),
    ...(route.ascentMeters === undefined ? [] : [{icon: 'trending-up' as const, label: 'Vzpon po viru', value: `↑ ${formatSlovenianNumber(route.ascentMeters)} m`}]),
  ];
  async function openSource(url: string) {
    setLinkError(false);
    try {await Linking.openURL(url);} catch {setLinkError(true);}
  }
  const links = [
    {label: 'Izvirni opis poti', url: route.source.url},
    ...(route.difficulty.level === 'unknown' ? [] : [{label: 'Vir zahtevnosti', url: route.difficulty.sourceUrl}]),
    {label: 'Izvirna fotografija', url: route.photo.url},
    {label: `Licenca fotografije · ${route.photo.license}`, url: route.photo.licenseUrl},
    ...(route.preset?.sources.map((url, index) => ({label: `Vir izbrane točke ${index + 1}`, url})) ?? []),
    ...(trail ? [{label: `Trasa: OpenStreetMap relacija ${trail.provenance.relation.id}`, url: trail.provenance.relation.url},
      {label: `Licenca trase · ${trail.provenance.licence.name}`, url: trail.provenance.licence.url},
      ...(trail.elevation.status === 'verified' ? [{label: `Licenca višin · ${trail.elevation.dataset}`, url: trail.elevation.licence.url}] : [])] : []),
  ];
  const creditLabels = ['Izvirna fotografija', `Licenca fotografije · ${route.photo.license}`];
  const mapCard = trail ? <TrailMapCard trail={trail} active={active} onOpen3D={() => onView3D?.()} /> : <RoutePreviewCard active={active} pace={own?.pace ?? null} plan={previewPlan} source={own ? 'own' : previewPlan ? 'auto' : null}
    preview={preview} onOpen3D={() => onView3D?.()} />;
  return <ScrollView testID="route-details-scroll" contentInsetAdjustmentBehavior="never"
    style={{backgroundColor: colors.forestDeep}} contentContainerStyle={{backgroundColor: colors.canvas}}>
    {/* Full-bleed hero: the photograph owns the top of the screen. */}
    <View testID="details-hero" style={[styles.hero, {minHeight: Math.min(460, Math.max(300, width * 0.88))}]}>
      {!photoFailed && photo ? <Image testID="details-photo" source={photo} resizeMode="cover" accessible={false}
        pointerEvents="none" style={styles.image} onError={() => setPhotoFailed(true)} />
        : <View style={styles.photoFallback}><Icon name="terrain" size={38} color={colors.onForest} />
          <Text style={styles.light}>Fotografija ni na voljo.</Text></View>}
      <Image testID="details-shade" source={require('../../assets/hero-shade.png')} resizeMode="stretch"
        accessible={false} pointerEvents="none" style={styles.image} />
      <View style={[styles.heroControls, {paddingTop: insets.top + spacing.sm,
        paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right)}]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nazaj na prejšnji zaslon" onPress={onBack}
          style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}><Icon name="chevron-left" size={28} /></Pressable>
        <View style={{flexDirection: 'row', gap: spacing.sm}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Deli pot" style={styles.circle}
          onPress={() => {void Share.share({message: `${route.name} · ${route.source.url}`}).catch(() => setLinkError(true));}}>
          <Icon name="share-variant-outline" size={23} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${saved ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
          accessibilityState={{selected: saved, disabled: busy, busy}} disabled={busy} onPress={() => favorites.toggle(route.id)}
          style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color={colors.primary} /> : <Icon name={saved ? 'heart' : 'heart-outline'} size={25} />}
        </Pressable></View>
      </View>
      <View style={styles.heroSpace} />
      <View style={[styles.heroText, {paddingLeft: Math.max(20, insets.left), paddingRight: Math.max(20, insets.right)}]}>
        <Text style={styles.tag}>SLOVENIJA / POTI</Text>
        <Text accessibilityRole="header" style={styles.title}>{route.name}</Text>
        <View style={styles.region}><Icon name="map-marker-outline" color={colors.onForestMuted} size={17} />
          <Text style={styles.regionText}>{route.region}</Text></View>

      </View>
    </View>
    <View style={[styles.body, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)}]}>
      {/* Published facts: the glanceable identity of the route, straight from the source. */}
      {trail ? <View style={styles.trailStats}><TrailFigures trail={trail} route={route} /></View> : <View style={[styles.stats]}>
        <View testID="details-metric-strip" style={[styles.metricRow, wrapMetrics && styles.metricWrap]}>
          {metrics.map(metric => <View key={metric.label} accessible accessibilityLabel={`${metric.label}: ${metric.value}`}
            style={styles.metric}>

            <View style={{flexShrink: 1}}>
              <Text style={styles.metricValue}>{metric.value}</Text>
              <Text style={styles.metricLabel}>{metric.label.replace(' po viru', '')}</Text>
            </View>
          </View>)}
        </View>
        {missingRouteFacts(route) && <Text style={styles.fineNote}>{missingRouteFacts(route)}</Text>}
        <Text style={styles.statsSource}>Po objavljenem opisu · {route.source.name.split(' · ')[0]}</Text>
      </View>}
      <View style={styles.introduction}>
        <View style={styles.heroChips}><DifficultyBadge difficulty={route.difficulty} />
          {trail && <VerifiedTrailBadge trail={trail} />}
          <Text style={styles.trailTag}>{route.tag}</Text></View>
        <Text style={styles.editorial} numberOfLines={descriptionExpanded ? undefined : 3}>{route.description}</Text>
        {route.description.length > 140 && <Button variant="ghost" expanded={descriptionExpanded}
          title={descriptionExpanded ? 'Pokaži manj' : 'Preberi več'} onPress={() => setDescriptionExpanded(value => !value)} />}
        <View style={styles.itinerary}><Icon name="map-marker-path" size={22} />
          <Text style={styles.itineraryText}>{route.itinerary}</Text></View>
      </View>
      {favorites.error && <View style={styles.error}><InlineStatus kind="error" message={favorites.error} />
        <Button title="Poskusi znova s priljubljenimi" busy={favorites.busy} variant="secondary" onPress={favorites.retry} /></View>}
      <View testID="details-information-layout" style={styles.stacked}>
        <View style={styles.explore}>
          <SectionTitle kicker="POGLEJ, KAM GREŠ" title="Raziskuj teren" />
          <Text style={styles.exploreNote}>{trail ? TRAIL_COPY.explore
            : 'Zemljevid in 3D prikazujeta izračun med izhodiščem in ciljem. Potek, čas in vzpon se lahko razlikujejo od objavljenega opisa zgoraj.'}</Text>
          {mapCard}
          {trail && <ElevationProfile trail={trail} />}
          <Button title="Ogled v 3D" icon="rotate-3d-variant" disabled={!(trail || previewPlan) || !onView3D} onPress={() => onView3D?.()} />
        </View>
        <View style={styles.planning}>
          <View style={styles.planningHeading}><Text style={styles.step}>NASLEDNJI KORAK</Text>
            <Text accessibilityRole="header" style={styles.planningTitle}>Naj postane tvoj pohod.</Text></View>
          <Text style={typography.body}>Izberi datum, prilagodi pot in se pripravi na odhod.</Text>
          <Button title="Uredi pot" variant="secondary" icon="map-marker-path" onPress={onOpenPlanner} />
          {trail && <Text testID="trail-planner-note" style={styles.exploreNote}>{TRAIL_COPY.planner}</Text>}
          <Disclosure key={route.id} title="Vreme in priprava" summary={own ? `Tvoj načrt · ${own.hike.date}` : 'Napoved in oprema za tvoj načrt'}>
            <CalculatedRouteContext associated={own} onPrepare={onPrepare} onPlan={onOpenPlanner} />
          </Disclosure>
        </View>
      </View>
      {previewPlan?.warnings.map((warning, index) => <InlineStatus key={index} kind="error" message={warning.message} />)}
    </View>
    {/* Fine print: every technical and provenance detail lives in this grounded,
        textured forest footer — part of the page's identity, out of the story. */}
    <View style={[styles.sources, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right),
      paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.lg}]}>
      <Image source={require('../../assets/topo.png')} resizeMode="cover" accessible={false}
        pointerEvents="none" style={[styles.image, {opacity: 0.1}]} />

      <Text style={styles.sourcesNote}>{route.preset ? '»Uredi pot« prenese izbrani točki; izračun se lahko razlikuje od objavljene trase.'
        : 'Brez preverjenih točk — »Uredi pot« odpre ročno izbiro in ohrani obstoječi načrt.'} Pred odhodom preveri trenutno stanje poti.</Text>
      <Disclosure title="O poti in zahtevnosti" summary="Objavljeni podatki · po viru">
        <Text accessibilityRole="header" style={typography.heading}>Potek poti</Text>
        <Text style={typography.body}>Objavljeni opis: {route.itinerary}</Text>
        {route.summitMeters !== undefined && <Text style={typography.caption}>Vrh {formatSlovenianNumber(route.summitMeters)} m · nadmorska višina, ne vzpon poti.</Text>}
        <Text style={typography.caption}>Zahtevnost velja za opisani pristop po viru, ne za nov izračun ali trenutno stanje poti.</Text>
      </Disclosure>
      <PublishedRouteAvailability details={details} trail={trail} />
      <Disclosure title="Viri in podatki">
        <Text style={typography.caption}>{route.source.name} · preverjeno {route.source.checked}</Text>
        {links.filter(link => !creditLabels.includes(link.label)).map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label}
          onPress={() => {void openSource(link.url);}} style={styles.link}>
          <Text style={styles.linkText}>{link.label}</Text><Icon name="open-in-new" size={16} />
        </Pressable>)}
      </Disclosure>
      {trail && <Text testID="trail-attribution" style={styles.sourcesNote}>Trasa: {trail.provenance.attribution}, {trail.provenance.licence.name}
        {trail.elevation.status === 'verified' ? ` · Višine: ${trail.elevation.attribution}` : ''}</Text>}
      <Text style={styles.sourcesNote}>Foto: {route.photo.title} · {route.photo.author} · {route.photo.license}. Prikaz je obrezan.</Text>
      <View style={styles.creditLinks}>{links.filter(link => creditLabels.includes(link.label)).map(link =>
        <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label} onPress={() => {void openSource(link.url);}} style={styles.link}>
          <Text style={styles.darkLinkText}>{link.label}</Text>
        </Pressable>)}</View>
      {linkError && <InlineStatus kind="error" message="Vira ni mogoče odpreti. Poskusi znova." />}
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  introduction: {gap: 18},
  editorial: {fontSize: 21, lineHeight: 30, color: colors.forest, fontWeight: '500', letterSpacing: -0.4},
  trailTag: {...typography.caption, flexShrink: 1},
  itinerary: {flexDirection: 'row', gap: 12, alignItems: 'center'},
  itineraryText: {...typography.caption, flex: 1, lineHeight: 21},
  explore: {gap: 14},
  exploreNote: {...typography.caption, lineHeight: 20},
  planning: {gap: 16, marginTop: 30, paddingTop: 26, borderTopWidth: 1, borderTopColor: colors.divider},
  planningHeading: {gap: 8},
  step: {fontSize: 11, fontWeight: '700', letterSpacing: 1.8, color: colors.leaf},
  planningTitle: {fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.8, color: colors.forest},
  hero: {backgroundColor: colors.forestDeep, overflow: 'hidden'},
  image: {position: 'absolute', left: 0, top: 0, width: '100%', height: '100%'},
  heroControls: {paddingHorizontal: spacing.lg, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg},
  circle: {minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  heroSpace: {flexGrow: 1, minHeight: 20},
  heroText: {paddingBottom: 28, gap: 10},
  tag: {color: colors.onForest, fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase',
    alignSelf: 'flex-start'},
  title: {color: colors.onForest, fontSize: 42, lineHeight: 46, fontWeight: '800', letterSpacing: -1.5},
  region: {flexDirection: 'row', gap: spacing.xs, alignItems: 'center'},
  regionText: {color: colors.onForestMuted, fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1},
  heroChips: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: 4},
  body: {gap: 28},
  trailStats: {paddingTop: 22},
  stats: {paddingVertical: 22, borderBottomWidth: 1, borderBottomColor: colors.divider, gap: 12},
  metricRow: {flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs},
  metricWrap: {flexWrap: 'wrap', gap: spacing.sm},
  metric: {flexShrink: 1, flexDirection: 'row', gap: spacing.sm, alignItems: 'center'},
  metricValue: {...typography.metric, fontSize: 22, lineHeight: 29, flexShrink: 1},
  metricLabel: {fontSize: 10, lineHeight: 13, fontWeight: '600', letterSpacing: 0.3, color: colors.muted, textTransform: 'uppercase'},
  statsSource: {...typography.caption, fontSize: 12, lineHeight: 18, letterSpacing: 0.2},
  stacked: {flexDirection: 'column'},
  sources: {gap: spacing.md, marginTop: spacing.xl, paddingTop: spacing.xl,
    backgroundColor: colors.forestDeep, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero, overflow: 'hidden'},
  sourcesNote: {...typography.caption, fontSize: 11, lineHeight: 16, color: colors.onForestMuted},
  creditLinks: {flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md},
  fineNote: {...typography.caption, fontSize: 11, lineHeight: 16},
  link: {minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  linkText: {...typography.caption, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
  darkLinkText: {...typography.caption, color: colors.onForestMuted, textDecorationLine: 'underline', flexShrink: 1},
  error: {gap: spacing.sm}, pressed: {opacity: 0.8}, light: {color: colors.onForest},
  photoFallback: {alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg, flexGrow: 1},
  unknown: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas},
});
