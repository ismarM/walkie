import { useState } from 'react';
import { Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type HikePlanResponse } from '@walkie/shared';
import { routeWeatherSamples } from '../planning';
import { poiLabels, strings } from '../strings';
import { colors, radii, spacing, typography } from '../theme';
import { Button, Card } from './ui';

export function HikingResults({plan}: {plan: HikePlanResponse}) {
  const [details, setDetails] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  // Prefer wrapping into full-width cards over compressing accessible text.
  const stacked = width < 360 || fontScale > 1.3;
  const stats = [
    [strings.distance, formatHikingDistance(plan.route.distanceMeters)],
    [strings.duration, formatHikingDuration(plan.route.durationSeconds)],
    [strings.elevation, plan.route.elevationGainMeters == null ? strings.unavailable : `${formatSlovenianNumber(plan.route.elevationGainMeters)} m`],
  ];
  const samples = routeWeatherSamples(plan.route.geometry, plan.weather.samples);
  return <Card>
    <Text accessibilityRole="header" style={typography.section}>{strings.overview}</Text>
    <View style={styles.grid}>
      {stats.map(([label, value]) => <View key={label} accessible accessibilityLabel={`${label}: ${value}`}
        style={[styles.stat, stacked && styles.stacked]}>
        <Text style={typography.caption}>{label}</Text>
        <Text style={styles.number}>{value}</Text>
      </View>)}
    </View>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={typography.heading}>{strings.weather}</Text>
      {plan.weather.status === 'available' ? <>
        <Text style={typography.caption}>{strings.weatherDaily}</Text>
        <View style={styles.grid}>
          {samples.map((sample, index) => <View key={index} testID={`route-weather-${index}`} style={[styles.forecast, stacked && styles.stacked]}>
            <Text accessibilityRole="header" style={typography.body}>{strings.weatherLocations[index]}</Text>
            {sample ? <>
              <Text style={typography.caption}>{sample.date}</Text>
              <Text accessibilityLabel={`Temperatura ${formatSlovenianNumber(sample.temperatureC, 1)} °C`} style={styles.number}>
                {formatSlovenianNumber(sample.temperatureC, 1)} °C
              </Text>
              <Text style={typography.caption}>Padavine {formatSlovenianNumber(sample.precipitationProbability)} %</Text>
              <Text style={typography.caption}>Veter {formatSlovenianNumber(sample.windSpeedKmh)} km/h</Text>
            </> : <Text style={typography.caption}>{strings.weatherSampleMissing}</Text>}
          </View>)}
        </View>
        <Button title={details ? strings.hideWeatherDetails : strings.showWeatherDetails} expanded={details}
          variant="secondary" onPress={() => setDetails(value => !value)} />
        {details && <View style={styles.section}>
          <Text style={typography.caption}>{strings.weatherDetails}</Text>
          {plan.weather.samples.map((sample, index) => <View key={index}>
            <Text style={typography.caption}>{sample.date} · {formatSlovenianNumber(sample.latitude, 4)}; {formatSlovenianNumber(sample.longitude, 4)}</Text>
            <Text style={typography.caption}>Temperatura {formatSlovenianNumber(sample.temperatureC, 1)} °C · verjetnost padavin {formatSlovenianNumber(sample.precipitationProbability)} % · veter {formatSlovenianNumber(sample.windSpeedKmh)} km/h</Text>
          </View>)}
        </View>}
      </> : <Text style={typography.body}>{strings.weatherUnavailable}</Text>}
    </View>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={typography.heading}>{strings.pois}</Text>
      {plan.pointsOfInterest.status === 'unavailable' ? <Text style={typography.body}>{strings.poisUnavailable}</Text>
        : plan.pointsOfInterest.items.length === 0 ? <Text style={typography.body}>{strings.poisEmpty}</Text>
        : <View style={styles.grid}>{plan.pointsOfInterest.items.map(poi => <View key={poi.id} style={[styles.poi, stacked && styles.stacked]}>
          <Text style={typography.heading}>{poi.name}</Text>
          <Text style={typography.caption}>{poiLabels[poi.type]}</Text>
        </View>)}</View>}
    </View>
    <View style={styles.section}>
      <Text style={typography.caption}>{strings.sources}</Text>
      <Text accessibilityRole="link" style={styles.attribution} onPress={() => { void Linking.openURL('https://openrouteservice.org/'); }}>{strings.routing}</Text>
      <Text style={typography.caption}>{strings.safety}</Text>
    </View>
  </Card>;
}
const styles = StyleSheet.create({
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  section: {gap: spacing.sm},
  stat: {flexBasis: 80, flexGrow: 1, flexShrink: 1, gap: spacing.xs},
  number: {...typography.heading, fontVariant: ['tabular-nums']},
  forecast: {flexBasis: 96, flexGrow: 1, flexShrink: 1, padding: spacing.sm,
    borderRadius: radii.control, backgroundColor: colors.soft, gap: spacing.xs},
  poi: {flexBasis: 140, flexGrow: 1, flexShrink: 1, padding: spacing.md,
    borderWidth: 1, borderColor: colors.divider, borderRadius: radii.control, gap: spacing.xs},
  stacked: {flexBasis: '100%'},
  attribution: {...typography.caption, minHeight: 48, paddingVertical: spacing.sm, textDecorationLine: 'underline'},
});
