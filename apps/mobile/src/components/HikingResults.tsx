import { useState, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { formatSlovenianNumber, type HikePlanResponse, type PacePreset } from '@walkie/shared';
import { routeWeatherSamples } from '../planning';
import { poiLabels, strings } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { Badge, Button, Card, Icon, IconChip, InlineStatus, SectionHeader, type IconName } from './ui';
import { RouteSummary } from './RouteSummary';

// Position glyphs only: the API has no weather-condition field, so none is drawn.
const sampleIcons: IconName[] = ['ray-start', 'ray-vertex', 'ray-end'];
const poiIcons: Record<keyof typeof poiLabels, IconName> = {
  mountain_hut: 'home-variant-outline', drinking_water: 'cup-water', shelter: 'tent', viewpoint: 'binoculars',
};

// `children` are secondary planner actions placed above the attribution footer.
export function HikingResults({plan,onPrepare,children,pace = null}: {plan: HikePlanResponse; onPrepare?: () => void; children?: ReactNode; pace?: PacePreset | null}) {
  const [details, setDetails] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  // Prefer wrapping into full-width cards over compressing accessible text.
  const stacked = width < 360 || fontScale > 1.3;
  const samples = routeWeatherSamples(plan.route.geometry, plan.weather.samples);
  const pois = plan.pointsOfInterest;
  return <View style={styles.root}>
    <Card style={styles.summary}>
      <Text accessibilityRole="header" style={typography.caption}>{strings.calculatedRoute}</Text>
      <RouteSummary route={plan.route} providerEstimate pace={pace} />
      <Text style={typography.caption}>{strings.providerElevationCaveat}</Text>
    </Card>
    <InlineStatus message={strings.providerTimeCaveat} />
    {onPrepare && <Button title="Pripravi se na pohod" icon="shield-check-outline" trailingIcon="chevron-right" onPress={onPrepare} />}
    <View style={styles.section}>
      <SectionHeader title={strings.weather} />
      {plan.weather.status === 'available' ? <>
        <Text style={typography.caption}>{strings.weatherDaily}</Text>
        <View style={styles.grid}>
          {samples.map((sample, index) => <View key={index} testID={`route-weather-${index}`}
            style={[styles.forecast, elevation.card, stacked && styles.stacked]}>
            <View style={styles.tileHeading}>
              <Icon name={sampleIcons[index]!} size={16} color={colors.leaf} />
              <Text accessibilityRole="header" style={styles.tileLabel}>{strings.weatherLocations[index]}</Text>
            </View>
            {sample ? <>
              <Text accessibilityLabel={`Temperatura ${formatSlovenianNumber(sample.temperatureC, 1)} °C`} style={styles.temperature}>
                {formatSlovenianNumber(sample.temperatureC, 1)} °C
              </Text>
              <Text style={styles.tileMeta}>Padavine {formatSlovenianNumber(sample.precipitationProbability)} %</Text>
              <Text style={styles.tileMeta}>Veter {formatSlovenianNumber(sample.windSpeedKmh)} km/h</Text>
              <Text style={styles.tileDate}>{sample.date}</Text>
            </> : <Text style={styles.tileMeta}>{strings.weatherSampleMissing}</Text>}
          </View>)}
        </View>
        <View style={styles.detailsToggle}>
          <Button title={details ? strings.hideWeatherDetails : strings.showWeatherDetails} expanded={details}
            variant="ghost" trailingIcon={details ? 'chevron-up' : 'chevron-down'} onPress={() => setDetails(value => !value)} />
        </View>
        {details && <View style={styles.details}>
          <Text style={typography.caption}>{strings.weatherDetails}</Text>
          {plan.weather.samples.map((sample, index) => <View key={index}>
            <Text style={styles.coordinates}>{sample.date} · {formatSlovenianNumber(sample.latitude, 4)}; {formatSlovenianNumber(sample.longitude, 4)}</Text>
          </View>)}
        </View>}
      </> : <InlineStatus icon="weather-cloudy-alert" message={strings.weatherUnavailable} />}
    </View>
    <View style={styles.section}>
      <SectionHeader title={strings.pois}
        right={pois.status === 'available' && pois.items.length > 0 ? <Badge label={formatSlovenianNumber(pois.items.length)} icon="map-marker-outline" /> : undefined} />
      {pois.status === 'unavailable' ? <InlineStatus icon="cloud-off-outline" message={strings.poisUnavailable} />
        : pois.items.length === 0 ? <InlineStatus icon="map-search-outline" message={strings.poisEmpty} />
        : <View style={styles.grid}>{pois.items.map(poi => <View key={poi.id} style={[styles.poi, elevation.card, stacked && styles.stacked]}>
          <IconChip name={poiIcons[poi.type]} size={32} />
          <Text style={typography.heading}>{poi.name}</Text>
          <Text style={typography.caption}>{poiLabels[poi.type]}</Text>
        </View>)}</View>}
    </View>
    {children}
    <View style={styles.footer}>
      <Text style={styles.fine}>{strings.safety}</Text>
      <Text style={styles.fine}>{strings.sources}</Text>
      <Text accessibilityRole="link" style={styles.attribution} onPress={() => { void Linking.openURL('https://openrouteservice.org/'); }}>{strings.routing}</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  root: {gap: spacing.lg},
  summary: {paddingHorizontal: spacing.md, paddingVertical: spacing.md},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  section: {gap: spacing.sm},
  forecast: {flexBasis: 96, flexGrow: 1, flexShrink: 1, padding: 10,
    borderRadius: radii.control + 2, backgroundColor: colors.surface, gap: 2},
  tileHeading: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: 2},
  tileLabel: {...typography.caption, fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.primary, flexShrink: 1},
  temperature: {fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4, color: colors.forest, fontVariant: ['tabular-nums']},
  tileMeta: {...typography.caption, fontSize: 12, lineHeight: 17, color: colors.text},
  tileDate: {...typography.caption, fontSize: 11, lineHeight: 15, marginTop: 2},
  detailsToggle: {alignSelf: 'flex-start', marginLeft: -spacing.lg, marginVertical: -spacing.xs},
  details: {gap: spacing.xs, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.soft},
  coordinates: {...typography.caption, fontVariant: ['tabular-nums']},
  poi: {flexBasis: 140, flexGrow: 1, flexShrink: 1, padding: spacing.md,
    backgroundColor: colors.surface, borderRadius: radii.control + 2, gap: spacing.xs},
  stacked: {flexBasis: '100%'},
  footer: {gap: spacing.xs, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider},
  fine: {...typography.caption, fontSize: 12, lineHeight: 17},
  attribution: {...typography.caption, fontSize: 12, lineHeight: 17, minHeight: 48, paddingVertical: spacing.sm, textDecorationLine: 'underline'},
});
