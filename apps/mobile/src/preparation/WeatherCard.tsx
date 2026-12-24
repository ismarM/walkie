import { StyleSheet, Text, View } from 'react-native';
import { PREPARATION_RULES, calendarDateInZone, deriveWeatherWarnings, forecastAgeMinutes, formatSlovenianNumber, heavyRain, isForecastStale, parseOffsetIso, strongWind, toIsoInZone,
  type HikeSchedule, type PlanPreparation, type ScheduleWeather, type SelectedRouteSnapshot, type StoredForecast } from '@walkie/shared';
import { Button, Card, Disclosure, Icon, InlineStatus, type IconName } from '../components/ui';
import { ageLabel, clockLabel, longDateLabel } from '../plan-schedule';
import { prepStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import type { ForecastBusy } from './use-preparation';

type Point = HikeSchedule['points'][number];
type Hour = ScheduleWeather['points'][number];
export type PointNames = readonly (string | null)[];
const pointName = (point: Point, names: PointNames) => names[point.index] ?? point.label ?? (point.role === 'start' ? t.startPoint : point.role === 'end' ? t.endPoint : t.via(point.index));
const where = (point: Point, names: PointNames) => point.role === 'start' ? t.atStart : point.role === 'end' ? t.atEnd : t.atPoint(pointName(point, names));

/** UI2 §3.4: likely rain and strong wind on this schedule. Nothing is shown when no known value reaches a limit. */
export function WeatherWarnings({prepared, names}: {prepared: PlanPreparation; names: PointNames}) {
  const {schedule, forecast} = prepared;
  const warnings = schedule.status === 'available' ? deriveWeatherWarnings(forecast?.weather ?? null) : [];
  if (schedule.status !== 'available' || warnings.length === 0) return null;
  return <View testID="weather-warnings" style={styles.warnings}>{warnings.map(warning => {
    const point = schedule.points.find(entry => entry.index === warning.pointIndex);
    return <View key={warning.kind} style={styles.warning}>
      <Icon name={warning.kind === 'rain' ? 'weather-pouring' : 'weather-windy'} size={24} color={colors.amber} />
      <Text accessibilityRole="alert" style={styles.warningText}>{warning.kind === 'rain' ? t.rain(clockLabel(warning.at), warning.value) : t.wind(point ? where(point, names) : '', warning.value)}</Text>
    </View>;
  })}</View>;
}

/** Arrival time, place, measured height and the hourly forecast at that time. Icons come only from known rain and wind values. */
export function WeatherCard({route, prepared, schedule, names, stored, busy, now, onLoad}: {
  route: SelectedRouteSnapshot; prepared: PlanPreparation; schedule: HikeSchedule; names: PointNames; stored: StoredForecast | null; busy: ForecastBusy; now: number; onLoad: () => void;
}) {
  const {forecast} = prepared, loading = busy.kind === 'loading';
  return <Card style={styles.card}><View testID="schedule-timeline">
    <Text accessibilityRole="header" style={typography.section}>{t.weather}</Text>
    {schedule.points.map((point, index) => <Row key={point.index} point={point} name={pointName(point, names)} first={index === 0} elevation={route.waypoints[point.index]?.elevationMeters ?? null}
      zone={point.timeZone === schedule.timeZone ? null : point.timeZone} hour={forecast?.weather.points.find(entry => entry.pointIndex === point.index) ?? null} />)}
  </View>
    {forecast && <ForecastNote weather={forecast.weather} schedule={schedule} now={now} />}
    {!forecast && loading && <InlineStatus kind="loading" label={t.loadingForecast} message={t.loadingForecast} />}
    {busy.kind === 'error' && <InlineStatus kind="error" message={busy.message} />}
    {!forecast && stored && !loading && <OutdatedForecast weather={stored.weather} now={now} />}
    {(forecast || !loading) && <Button title={busy.kind === 'error' ? t.retry : forecast ? t.refresh : t.load} icon={forecast || busy.kind === 'error' ? 'refresh' : 'weather-partly-cloudy'} variant="secondary" busy={loading} onPress={onLoad} />}
  </Card>;
}
const number = (value: number) => formatSlovenianNumber(value);
function hourIcon(hour: Hour): {name: IconName; warn: boolean} | null {
  if (heavyRain(hour)) return {name: 'weather-pouring', warn: true};
  if (strongWind(hour)) return {name: 'weather-windy', warn: true};
  if (hour.precipitationProbability >= PREPARATION_RULES.rainFromPercent) return {name: 'weather-rainy', warn: false};
  if (hour.windSpeedKmh >= PREPARATION_RULES.windFromKmh) return {name: 'weather-windy', warn: false};
  return null;
}
function Row({point, name, elevation, zone, hour, first}: {point: Point; name: string; elevation: number | null; zone: string | null; hour: Hour | null; first: boolean}) {
  const time = clockLabel(point.arrival ?? point.departure), place = `${name}${zone ? ` (${zone})` : ''}${elevation === null ? '' : ` · ${number(elevation)} m`}`;
  const rest = point.breakMinutes > 0 ? t.breakUntil(point.breakMinutes, clockLabel(point.departure)) : null;
  const rain = hour !== null && heavyRain(hour), wind = hour !== null && strongWind(hour), icon = hour && hourIcon(hour);
  const spoken = [`${place}: ${point.arrival ? t.arrival.toLocaleLowerCase('sl-SI') : t.departure.toLocaleLowerCase('sl-SI')} ob ${time}`, rest,
    hour && t.spokenWeather(number(hour.temperatureC), number(hour.precipitationProbability), number(hour.windSpeedKmh)),
    rain || wind ? `${t.spokenWarning}: ${[rain ? t.heavyRain : null, wind ? t.strongWind : null].filter(Boolean).join(', ')}` : null].filter(Boolean).join('. ');
  return <View testID={`weather-row-${point.index}`} accessible accessibilityLabel={spoken} style={[styles.row, !first && styles.divided]}>
    <Text style={styles.time}>{time}</Text>
    <View style={styles.icon}>{icon && <Icon name={icon.name} size={26} color={icon.warn ? colors.amber : colors.primary} />}</View>
    <View style={styles.text}>
      <Text style={styles.place}>{place}</Text>
      {hour && <View style={styles.values}>
        <Text style={typography.caption}>{number(hour.temperatureC)} °C</Text>
        <Value text={`${number(hour.precipitationProbability)} %`} warn={rain} />
        <Value text={`${number(hour.windSpeedKmh)} km/h`} warn={wind} />
      </View>}
      {rest && <Text style={typography.caption}>{rest}</Text>}
    </View>
  </View>;
}
const Value = ({text, warn}: {text: string; warn: boolean}) => <View style={styles.valueRow}>
  {warn && <Icon name="alert" size={14} color={colors.amber} />}<Text style={[typography.caption, warn && styles.over]}>{text}</Text></View>;

function ForecastNote({weather, schedule, now}: {weather: ScheduleWeather; schedule: HikeSchedule; now: number}) {
  if (weather.status === 'unavailable') return <InlineStatus message={weather.reason === 'outside_horizon' && parseOffsetIso(schedule.departure)!.epochMs < now ? t.weatherPast : t.weatherUnavailable[weather.reason]} />;
  const local = toIsoInZone(Date.parse(weather.retrievedAt), schedule.timeZone);
  return <View style={styles.note} testID="forecast-note">
    {weather.status === 'partial' && <Text style={typography.caption}>{t.weatherPartial(weather.points.length, schedule.points.length)}</Text>}
    <Text style={typography.caption} testID="forecast-age">{local.slice(0, 10) === calendarDateInZone(now, schedule.timeZone) ? t.source(clockLabel(local)) : t.sourceDay(longDateLabel(local), clockLabel(local))}</Text>
    {isForecastStale(weather.retrievedAt, now) && <InlineStatus icon="clock-alert-outline" message={t.forecastStale} />}
  </View>;
}
function OutdatedForecast({weather, now}: {weather: ScheduleWeather; now: number}) {
  return <Disclosure title={t.forecastOutdated} {...(weather.status === 'unavailable' ? {} : {summary: t.forecastAge(ageLabel(forecastAgeMinutes(weather.retrievedAt, now)))})}>
    {weather.status === 'unavailable' ? <Text style={typography.caption}>{t.weatherUnavailable[weather.reason]}</Text>
      : weather.points.map(point => <Text key={point.pointIndex} style={typography.caption}>{clockLabel(point.at)} · {t.spokenWeather(number(point.temperatureC), number(point.precipitationProbability), number(point.windSpeedKmh))}</Text>)}
  </Disclosure>;
}
const styles = StyleSheet.create({
  card: {gap: spacing.sm},
  warnings: {gap: spacing.sm, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  warning: {flexDirection: 'row', alignItems: 'center', gap: spacing.md}, warningText: {...typography.heading, color: colors.amber, flex: 1},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingVertical: spacing.sm}, divided: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider},
  time: {...typography.heading, minWidth: 50, fontVariant: ['tabular-nums']}, icon: {width: 32, alignItems: 'center'}, text: {flex: 1, gap: 2}, place: {...typography.body, fontWeight: '600'},
  values: {flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md}, valueRow: {flexDirection: 'row', alignItems: 'center', gap: 3}, over: {color: colors.amber, fontWeight: '800'},
  note: {gap: spacing.xs},
});
