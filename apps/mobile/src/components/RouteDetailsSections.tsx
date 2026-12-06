import { demoWeather } from '../route-details-demo';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, routeFigures, type HikePlanResponse, type PacePreset } from '@walkie/shared';
import { mapCoordinates, routeRegion } from '../planning';
import type { RoutePreview } from '../use-route-preview';
import type { DemoEquipment, DemoMilestone, DemoReview, RouteDetailsDemo } from '../route-details-demo';
import { EndPin, StartPin } from './MapPins';
import { Button, Icon, InlineStatus, type IconName } from './ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

// Visible provenance indicator for design-phase sample content. Deliberately
// quiet: provenance stays legible without dominating the composition.
export function DemoTag({label = 'Demo podatki'}: {label?: string}) {
  return <View style={styles.demoTag} accessibilityLabel={`${label} — vzorčna vsebina, ne preverjeni podatki`} accessible>
    <View style={styles.demoDot} />
    <Text style={styles.demoTagText}>{label}</Text>
  </View>;
}

// Quiet editorial section header: small uppercase kicker above the title keeps
// hierarchy clear without oversized headings competing with content.
export function SectionTitle({kicker, title, right, onDark = false}: {kicker?: string; title: string; right?: ReactNode; onDark?: boolean}) {
  return <View style={styles.sectionTitle}>
    <View style={{flex: 1, gap: 1}}>
      {kicker && <Text style={[styles.kicker, onDark && {color: '#9fd3ae'}]}>{kicker}</Text>}
      <Text accessibilityRole="header" style={[styles.sectionTitleText, onDark && {color: colors.onForest}]}>{title}</Text>
    </View>
    {right}
  </View>;
}

export function CharacteristicChips({items}: {items: RouteDetailsDemo['characteristics']}) {
  return <View style={styles.chips}>
    {items.map(chip => <View key={chip.label} style={styles.chip}>
      <Icon name={chip.icon} size={15} color={colors.onForest} />
      <Text style={styles.chipText}>{chip.label}</Text>
    </View>)}
  </View>;
}

// Compact non-interactive map card. Geometry is always a real ORS calculation
// (the user's own, or the automatic preview) — never published-trail imagery.
export function RoutePreviewCard({plan, source, preview, onOpen3D, active = true, pace = null}: {
  active?: boolean; pace?: PacePreset | null; plan: HikePlanResponse | null; source: 'own' | 'auto' | null;
  preview: RoutePreview & {retry: () => void}; onOpen3D: () => void;
}) {
  const coordinates = useMemo(() => (plan ? mapCoordinates(plan.route.geometry) : []), [plan]);
  if (!plan) {
    return <View style={[styles.mapCard, styles.mapEmpty, elevation.card]} testID="details-map-empty">
      {preview.status === 'loading' ? <InlineStatus kind="loading" message="Samodejni izračun predogleda poti …" />
        : preview.status === 'error' ? <>
          <InlineStatus kind="error" message={preview.message} />
          <Button title="Poskusi znova s predogledom" variant="secondary" onPress={preview.retry} />
        </> : <InlineStatus message="Za to pot ni preverjenih točk, zato samodejni predogled ni mogoč. Pot lahko načrtuješ ročno." />}
    </View>;
  }
  const region = routeRegion(coordinates);
  // The calculated connection carries its own statistics, deliberately separate
  // from the published description: both are real, they describe different things.
  const stats = [formatHikingDistance(plan.route.distanceMeters), `≈ ${formatHikingDuration(routeFigures(plan.route, pace).walkingSeconds!)}`,
    ...(plan.route.elevationGainMeters == null ? [] : [`↑ ${formatSlovenianNumber(plan.route.elevationGainMeters)} m`])];
  return <View style={[styles.mapCard, elevation.card]} testID="details-map-preview">
    <View style={styles.mapClip} pointerEvents="none">
      {active && <MapView key={JSON.stringify(plan.route.geometry)} style={styles.map} initialRegion={region} accessibilityLabel="Predogled izračunane poti"
        scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false}
        showsPointsOfInterests={false}>
        {coordinates.length > 1 && <>
          <Polyline coordinates={coordinates} strokeColor="rgba(255,255,255,0.95)" strokeWidth={8} lineCap="round" lineJoin="round" />
          <Polyline coordinates={coordinates} strokeColor={colors.route} strokeWidth={4.5} lineCap="round" lineJoin="round" />
          <Marker coordinate={coordinates[0]} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><StartPin /></Marker>
          <Marker coordinate={coordinates[coordinates.length - 1]} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><EndPin /></Marker>
        </>}
      </MapView>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Odpri pot v 3D pogledu" onPress={onOpen3D}
      style={({pressed}) => [styles.mapExpand, elevation.floating, pressed && {opacity: 0.8}]}>
      <Icon name="rotate-3d-variant" size={19} color={colors.primary} />
    </Pressable>
    <View style={styles.mapFooter} accessible
      accessibilityLabel={`Izračunana povezava: ${stats.join(', ')}`}>
      <View style={styles.mapStats}>
        {stats.map((value, index) => <View key={value} style={styles.mapStat}>
          {index > 0 && <View style={styles.mapStatDot} />}
          <Text style={styles.mapStatText}>{value}</Text>
        </View>)}
      </View>
      <View style={styles.sourceChip}><Text style={styles.sourceChipText}>{source === 'own' ? 'Tvoj izračun' : 'Predogled poti'}</Text></View>
    </View>
    <Text style={styles.mapNote}>Podatki te trase · enaki v 3D pogledu.</Text>
  </View>;
}

// Each stop kind gets its own icon and tint so the timeline reads as a journey,
// not a uniform list: filled green endpoints, airy tinted stops in between.
const milestoneLook: Record<DemoMilestone['kind'], {icon: IconName; filled: boolean}> = {
  start: {icon: 'flag-variant', filled: true}, hut: {icon: 'home-variant-outline', filled: false},
  viewpoint: {icon: 'binoculars', filled: false}, summit: {icon: 'image-filter-hdr', filled: true},
  rest: {icon: 'bench-back', filled: false}, finish: {icon: 'flag-checkered', filled: true},
};

// Shows the key milestones first; the rest expand on request (progressive disclosure).
export function MilestoneTimeline({milestones, initialCount = 3}: {milestones: DemoMilestone[]; initialCount?: number}) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = milestones.length > initialCount;
  const visible = expanded || !collapsible ? milestones : milestones.slice(0, initialCount);
  return <View style={styles.timeline} testID="details-demo-timeline">
    {visible.map((milestone, index) => {
      const look = milestoneLook[milestone.kind];
      return <View key={milestone.name} style={styles.milestone}>
        <View style={styles.timelineRail}>
          <View style={[styles.timelineNode, look.filled && styles.timelineFilled]}>
            <Icon name={look.icon} size={15} color={look.filled ? colors.onForest : colors.route} />
          </View>
          {(index < visible.length - 1 || (collapsible && !expanded)) && <View style={styles.timelineLine} />}
        </View>
        <View style={styles.milestoneBody}>
          <Text style={styles.milestoneName}>{milestone.name}</Text>
          <View style={styles.milestoneMetaRow}>
            <Text style={styles.milestoneMeta}>{milestone.timeLabel}</Text>
            <View style={styles.elevationPill}>
              <Icon name="altimeter" size={11} color={colors.primary} />
              <Text style={styles.elevationPillText}>{milestone.elevationLabel}</Text>
            </View>
          </View>
        </View>
      </View>;
    })}
    {collapsible && <Button variant="ghost" expanded={expanded}
      title={expanded ? 'Pokaži manj' : `Celoten potek (${milestones.length})`}
      trailingIcon={expanded ? 'chevron-up' : 'chevron-down'}
      onPress={() => setExpanded(value => !value)} />}
  </View>;
}

export function EquipmentCards({items}: {items: DemoEquipment[]}) {
  return <View style={styles.equipmentRow} testID="details-demo-equipment">
    {items.map(item => <View key={item.label} style={styles.equipmentCard}>
      <View style={styles.equipmentIconCircle}><Icon name={item.icon} size={26} color={colors.primary} /></View>
      <Text style={styles.equipmentLabel}>{item.label}</Text>
    </View>)}
  </View>;
}

function Stars({rating}: {rating: number}) {
  return <View style={styles.stars} accessibilityLabel={`Ocena ${formatSlovenianNumber(rating, 1)} od 5`} accessible>
    {[1, 2, 3, 4, 5].map(step => <Icon key={step} size={16} color="#d99a06"
      name={rating >= step ? 'star' : rating >= step - 0.5 ? 'star-half-full' : 'star-outline'} />)}
  </View>;
}

export function ReviewsCard({demo}: {demo: RouteDetailsDemo}) {
  const review: DemoReview = demo.reviews[0];
  return <View style={[styles.reviews, elevation.card]} testID="details-demo-reviews">
    <View style={styles.reviewsHead}>
      <Text accessibilityRole="header" style={styles.reviewsTitle}>Ocene pohodnikov</Text>
      <DemoTag label="Demo podatki" />
    </View>
    <View style={styles.reviewsBody}>
      <View style={styles.ratingBlock}>
        <Text style={styles.ratingValue}>{formatSlovenianNumber(demo.ratingAverage, 1)}</Text>
        <Stars rating={demo.ratingAverage} />
        <Text style={typography.caption}>({formatSlovenianNumber(demo.ratingCount)} ocen)</Text>
      </View>
      <View style={styles.reviewQuote}>
        <Icon name="format-quote-open" size={26} color={colors.leaf} />
        <Text style={styles.quoteText}>{review.text}</Text>
        <View style={styles.reviewAuthorRow}>
          <View style={styles.reviewAvatar}><Text style={styles.reviewAvatarText}>{review.author.slice(0, 1)}</Text></View>
          <Text style={typography.caption}>{review.author} · {review.when}</Text>
        </View>
      </View>
    </View>
    <Text style={styles.reviewNote}>Vzorčne ocene za oblikovanje. Oddaja resničnih ocen še ni mogoča.</Text>
  </View>;
}

export function DemoWeatherCard({plan, date}: {plan: HikePlanResponse | null; date: string | null}) {
  const real = plan?.weather.status === 'available' ? plan.weather.samples[0] : null;
  const weather = real ?? demoWeather;
  return <View style={[styles.weatherCard, elevation.card]} testID="details-weather-summary">
    <View style={styles.reviewsHead}>
      <Text style={typography.heading}>{real ? 'Napoved Open-Meteo' : 'Vremenski prikaz'}</Text>{!real && <DemoTag />}</View>
    <View style={styles.weatherBody}>
      <Icon name="weather-partly-cloudy" size={44} color={colors.amber} />
      <Text style={styles.weatherTemp}>{formatSlovenianNumber(weather.temperatureC, 1)} °C</Text>
      <View style={styles.weatherFacts}>
        <View style={styles.weatherFact}><Icon name="weather-windy" size={15} color={colors.primary} />
          <Text style={styles.weatherFactText}>{weather.windSpeedKmh} km/h</Text></View>
        <View style={styles.weatherFact}><Icon name="water-outline" size={15} color={colors.primary} />
          <Text style={styles.weatherFactText}>{weather.precipitationProbability} %</Text></View>
      </View>
    </View>
    <Text style={styles.weatherNote}>{real ? `${date} · Izhodišče · dnevne najvišje vrednosti, ne vreme ob prihodu.`
      : 'Demo vreme — vzorčni prikaz, ni živa napoved. Ne uporabljaj za načrtovanje.'}</Text>
  </View>;
}

const styles = StyleSheet.create({
  demoTag: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing.sm, paddingVertical: 3,
    borderRadius: radii.pill, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.divider},
  demoDot: {width: 5, height: 5, borderRadius: 3, backgroundColor: colors.amber},
  demoTagText: {fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 0.2, color: colors.muted},
  sectionTitle: {flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm},
  kicker: {...typography.overline, fontSize: 10, letterSpacing: 1.2, color: colors.leaf},
  sectionTitleText: {fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, color: colors.forest},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  chip: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radii.pill, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  chipText: {fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.onForest},
  mapCard: {borderRadius: 20, backgroundColor: colors.soft, padding: 0, gap: 12, overflow: 'hidden'},
  mapEmpty: {padding: spacing.md, gap: spacing.sm},
  mapClip: {borderRadius: radii.card - 6, overflow: 'hidden'},
  map: {height: 280},
  mapExpand: {position: 'absolute', top: spacing.md, right: spacing.md, width: 48, height: 48,
    borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  mapFooter: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.sm, paddingTop: 2, flexWrap: 'wrap'},
  mapStats: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: 2, flexShrink: 1},
  mapStat: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  mapStatDot: {width: 3, height: 3, borderRadius: 2, backgroundColor: colors.border},
  mapStatText: {...typography.metric, fontSize: 15, lineHeight: 20},
  sourceChip: {paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: colors.soft},
  sourceChipText: {fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 0.3, color: colors.primary},
  mapNote: {...typography.caption, fontSize: 11, lineHeight: 15, paddingHorizontal: spacing.sm, paddingBottom: 14},
  timeline: {gap: 0},
  milestone: {flexDirection: 'row', gap: spacing.md},
  timelineRail: {alignItems: 'center', width: 32},
  timelineNode: {width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.mint,
    backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center'},
  timelineFilled: {backgroundColor: colors.route, borderColor: colors.route},
  timelineLine: {flex: 1, width: 3, minHeight: 14, borderRadius: 2, backgroundColor: colors.mint, marginVertical: 2},
  milestoneBody: {flex: 1, paddingBottom: spacing.md, gap: 3, paddingTop: 2},
  milestoneName: {...typography.heading, fontSize: 15, lineHeight: 20, flexShrink: 1},
  milestoneMetaRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap'},
  milestoneMeta: {...typography.caption, fontVariant: ['tabular-nums'], fontWeight: '600'},
  elevationPill: {flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2,
    borderRadius: radii.pill, backgroundColor: colors.soft},
  elevationPillText: {fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums']},
  equipmentRow: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  equipmentCard: {flexBasis: 76, flexGrow: 1, alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm},
  equipmentIconCircle: {width: 54, height: 54, borderRadius: 27, backgroundColor: colors.soft,
    borderWidth: 1.5, borderColor: colors.mint, alignItems: 'center', justifyContent: 'center'},
  equipmentLabel: {fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.text, textAlign: 'center'},
  reviews: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.md},
  reviewsHead: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap'},
  reviewsTitle: {...typography.heading, fontSize: 17, lineHeight: 22, flexShrink: 1},
  reviewsBody: {flexDirection: 'row', gap: spacing.lg, alignItems: 'center'},
  ratingBlock: {alignItems: 'center', gap: 3, minWidth: 92, backgroundColor: colors.soft,
    borderRadius: radii.control, paddingVertical: spacing.md, paddingHorizontal: spacing.sm},
  ratingValue: {fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: colors.forest},
  stars: {flexDirection: 'row', gap: 1},
  reviewQuote: {flex: 1, gap: 4},
  quoteText: {...typography.body, fontStyle: 'italic', fontSize: 14, lineHeight: 21},
  reviewAuthorRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2},
  reviewAvatar: {width: 24, height: 24, borderRadius: 12, backgroundColor: colors.mint,
    alignItems: 'center', justifyContent: 'center'},
  reviewAvatarText: {fontSize: 12, fontWeight: '800', color: colors.primary},
  reviewNote: {...typography.caption, fontSize: 11, lineHeight: 15},
  weatherCard: {backgroundColor: colors.soft, borderRadius: radii.card, padding: spacing.lg, gap: spacing.sm},
  weatherBody: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap'},
  weatherTemp: {fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.8, color: colors.forest,
    fontVariant: ['tabular-nums']},
  weatherFacts: {gap: 4, marginLeft: 'auto'},
  weatherFact: {flexDirection: 'row', alignItems: 'center', gap: 6},
  weatherFactText: {...typography.caption, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums']},
  weatherNote: {...typography.caption, fontSize: 11, lineHeight: 15},
});
