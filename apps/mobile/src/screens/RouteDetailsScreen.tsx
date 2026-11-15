import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber } from '@walkie/shared';
import { useSharedFavorites } from '../FavoritesProvider';
import { missingRouteFacts } from '../home-routes';
import { resolveRouteDetails, type AssociatedRoutePlan, type PublishedRouteDetails } from '../route-details';
import { routePhoto } from '../route-photos';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { PublishedRouteAvailability } from '../components/PublishedRouteAvailability';
import { CalculatedRouteContext } from '../components/CalculatedRouteContext';
import { Button, Disclosure, ForestHeader, Icon, InlineStatus, type IconName } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

export function RouteDetailsScreen({routeId, associated, onBack, onOpenPlanner, onPrepare, details: suppliedDetails}: {
  details?: PublishedRouteDetails; routeId: string; associated: AssociatedRoutePlan | null;
  onBack: () => void; onOpenPlanner: () => void; onPrepare: () => void;
}) {
  const details = suppliedDetails ?? resolveRouteDetails(routeId);
  const favorites = useSharedFavorites();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const narrow = width < 600 || fontScale > 1.3;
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
    ...(route.distanceMeters === undefined ? [] : [{icon: 'arrow-left-right' as const, label: 'Dolžina po viru', value: formatHikingDistance(route.distanceMeters)}]),
    ...(route.ascentMeters === undefined ? [] : [{icon: 'terrain' as const, label: 'Vzpon po viru', value: `↑ ${formatSlovenianNumber(route.ascentMeters)} m`}]),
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
  ];
  return <ScrollView testID="route-details-scroll" contentInsetAdjustmentBehavior="never"
    contentContainerStyle={{paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.lg, backgroundColor: colors.canvas}}>
    <ForestHeader style={[styles.header, {paddingLeft:Math.max(16,insets.left),paddingRight:Math.max(16,insets.right)}]}><Icon name="terrain" size={32} color={colors.onForest} />
      <Text style={styles.brand}>Walkie</Text></ForestHeader>
    <View testID="details-hero" style={[styles.hero, {minHeight: Math.min(280, Math.max(210, width * 0.57))}]}>
      {!photoFailed && photo ? <Image testID="details-photo" source={photo} resizeMode="cover" accessible={false}
        pointerEvents="none" style={styles.image} onError={() => setPhotoFailed(true)} />
        : <View style={styles.photoFallback}><Icon name="terrain" size={38} color={colors.onForest} />
          <Text style={styles.light}>Fotografija ni na voljo.</Text></View>}
      <Image testID="details-shade" source={require('../../assets/hero-shade.png')} resizeMode="stretch"
        accessible={false} pointerEvents="none" style={styles.image} />
      <View style={[styles.heroControls,{paddingLeft:Math.max(16,insets.left),paddingRight:Math.max(16,insets.right)}]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nazaj na prejšnji zaslon" onPress={onBack}
          style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}><Icon name="chevron-left" size={28} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${saved ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
          accessibilityState={{selected: saved, disabled: busy, busy}} disabled={busy} onPress={() => favorites.toggle(route.id)}
          style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color={colors.primary} /> : <Icon name={saved ? 'heart' : 'heart-outline'} size={25} />}
        </Pressable>
      </View>
      <View style={styles.heroSpace} />
      <View style={[styles.heroText,{paddingLeft:Math.max(16,insets.left),paddingRight:Math.max(16,insets.right)}]}><Text accessibilityRole="header" style={styles.title}>{route.name}</Text>
        <View style={styles.region}><Icon name="map-marker-outline" color={colors.onForest} size={20} />
          <Text style={styles.regionText}>{route.region}</Text></View>
        <Text style={styles.tag}>{route.tag}</Text>
      </View>
    </View>
    <View style={[styles.body, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)}]}>
      <View style={[styles.stats, elevation.card]}>
        <View testID="details-metric-strip" style={[styles.metricRow, wrapMetrics && styles.metricWrap]}>{metrics.map(metric => <View key={metric.label} accessible accessibilityLabel={`${metric.label}: ${metric.value}`} style={styles.metric}>
          <Icon name={metric.icon} size={16} /><Text style={styles.metricText}>{metric.value}</Text>
        </View>)}<DifficultyBadge difficulty={route.difficulty} inline /></View>

        {missingRouteFacts(route) && <Text style={typography.caption}>{missingRouteFacts(route)}</Text>}
      </View>
      <Button title="Odpri v načrtovalniku" icon="map-marker-path" trailingIcon="chevron-right" onPress={onOpenPlanner} />
      <Text style={styles.actionHint}>{route.preset ? 'Prenese izbrani točki, ne objavljene trase. Izračun se lahko razlikuje.'
        : 'Brez preverjenih točk. Odpre ročno izbiro in ohrani obstoječi načrt.'}</Text>
      {favorites.error && <View style={styles.error}><InlineStatus kind="error" message={favorites.error} />
        <Button title="Poskusi znova s priljubljenimi" busy={favorites.busy} variant="secondary" onPress={favorites.retry} /></View>}
      <View testID="details-information-layout" style={[styles.columns, narrow && styles.stacked]}>
        <View style={styles.column}>
          <View style={styles.description}><Text accessibilityRole="header" style={typography.section}>Kratek opis</Text>
            <Text style={typography.body}>{route.description}</Text></View>
          <Disclosure title="O poti in zahtevnosti" summary="Objavljeni podatki · po viru">
            <Text accessibilityRole="header" style={typography.heading}>Potek poti</Text>
            <Text style={typography.body}>{route.itinerary}</Text>
            {route.summitMeters !== undefined && <Text style={typography.caption}>Vrh {formatSlovenianNumber(route.summitMeters)} m · nadmorska višina, ne vzpon poti.</Text>}
            <Text style={typography.caption}>Zahtevnost velja za opisani pristop po viru, ne za nov izračun ali trenutno stanje poti.</Text>
          </Disclosure>
        </View>
        <View style={styles.column}>
          <PublishedRouteAvailability details={details} />
          <CalculatedRouteContext associated={associated?.routeId === route.id ? associated : null} onPrepare={onPrepare} onPlan={onOpenPlanner} />
        </View>
      </View>
      <View style={styles.sources}>
        <Text style={styles.note}>Zahtevnost po viru; pred odhodom preveri trenutno stanje poti.</Text>
        <Disclosure title="Viri in podatki">
        <Text style={typography.caption}>{route.source.name} · preverjeno {route.source.checked}</Text>

        {links.filter(link => !['Izvirna fotografija', `Licenca fotografije · ${route.photo.license}`].includes(link.label)).map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label}
          onPress={() => {void openSource(link.url);}} style={styles.link}>
          <Text style={styles.linkText}>{link.label}</Text><Icon name="open-in-new" size={16} />
        </Pressable>)}
        </Disclosure>
        <Text style={styles.note}>Foto: {route.photo.title} · {route.photo.author} · {route.photo.license}. Prikaz je obrezan.</Text>
        <View style={styles.creditLinks}>{links.filter(link => ['Izvirna fotografija', `Licenca fotografije · ${route.photo.license}`].includes(link.label)).map(link =>
          <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label} onPress={() => {void openSource(link.url);}} style={styles.link}>
            <Text style={styles.linkText}>{link.label}</Text>
          </Pressable>)}</View>
        {linkError && <InlineStatus kind="error" message="Vira ni mogoče odpreti. Poskusi znova." />}
      </View>
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  header: {padding: spacing.lg, flexDirection: 'row', gap: spacing.sm, alignItems: 'center'},
  brand: {color: colors.onForest, fontSize: 26, lineHeight: 32, fontWeight: '800', flexShrink: 1},
  hero: {backgroundColor: colors.forestDeep, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero,
    overflow: 'hidden', marginTop: -2, paddingBottom: 32},
  image: {position: 'absolute', left: 0, top: 0, width: '100%', height: '100%'},
  heroControls: {padding: spacing.lg, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg},
  circle: {minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  heroSpace: {flexGrow: 1, minHeight: 22},
  heroText: {paddingHorizontal: spacing.lg, gap: spacing.xs},
  title: {color: colors.onForest, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.8},
  region: {flexDirection: 'row', gap: spacing.xs, alignItems: 'center'},
  regionText: {color: colors.onForest, fontSize: 16, lineHeight: 22, fontWeight: '500', flexShrink: 1},
  tag: {color: colors.onForest, fontSize: 12, lineHeight: 18, fontWeight: '600', backgroundColor: colors.glass,
    alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden'},
  body: {marginTop: -20, gap: spacing.md},
  stats: {backgroundColor: '#fffefa', borderRadius: radii.card, padding: spacing.md, gap: spacing.xs},
  metricRow: {flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', gap: 6, justifyContent: 'space-between'},
  metricWrap: {flexWrap:'wrap',gap:spacing.sm},
  metric: {flexDirection: 'row', gap: spacing.xs, alignItems: 'center', flexShrink: 1},
  metricText: {...typography.metric, fontSize: 13, lineHeight: 19, flexShrink: 1},
  actionHint: {...typography.caption, fontSize: 12, lineHeight: 18, marginTop: -spacing.sm},
  columns: {flexDirection: 'row', gap: spacing.md}, stacked: {flexDirection: 'column'},
  column: {flex: 1, gap: spacing.md}, description: {gap: spacing.sm, paddingVertical: spacing.xs},
  sources: {gap: spacing.xs}, creditLinks: {flexDirection:'row',flexWrap:'wrap',columnGap:spacing.md}, note: {...typography.caption,fontSize:11,lineHeight:16},
  link: {minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  linkText: {...typography.caption, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
  error: {gap: spacing.sm}, pressed: {opacity: 0.8}, light: {color: colors.onForest},
  photoFallback: {alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg},
  unknown: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas},
});
