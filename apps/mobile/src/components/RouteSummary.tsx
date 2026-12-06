import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ROUTE_FIGURE_LABELS, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, routeFigures, type PacePreset, type PlannedRoute } from '@walkie/shared';
import { colors, spacing, typography } from '../theme';
import { strings } from '../strings';
import { Icon, type IconName } from './ui';

// One strip of real backend values, styled after the reference stat bars.
export function RouteSummary({route,compact = false, providerEstimate = false, pace = null}: {route: Pick<PlannedRoute, 'distanceMeters' | 'durationSeconds' | 'elevationGainMeters'>; compact?: boolean; providerEstimate?: boolean; pace?: PacePreset | null}) {
  const {width,fontScale} = useWindowDimensions();
  const stacked = (!compact && width < 360) || fontScale > 1.3;
  // Visible captions are short; the accessible label keeps the full wording.
  const stats: [string, string, IconName, string?][] = [
    [strings.distance,formatHikingDistance(route.distanceMeters),'arrow-left-right'],
    [providerEstimate ? ROUTE_FIGURE_LABELS.walkingTime : strings.duration,formatHikingDuration(routeFigures(route,pace).walkingSeconds!),'clock-outline',
      providerEstimate ? ROUTE_FIGURE_LABELS.walkingTime : strings.durationShort],
    [strings.elevation,route.elevationGainMeters == null ? strings.unavailable : `${formatSlovenianNumber(route.elevationGainMeters)} m`,'terrain'],
  ];
  return <View style={styles.row}>
    {stats.map(([label,value,icon,short],index) => <View key={label} accessible accessibilityLabel={`${label}: ${value}`}
      style={[styles.stat,stacked ? styles.stacked : index > 0 && styles.divided]}>
      <View style={styles.labelRow}><Icon name={icon} size={15} color={colors.leaf} /><Text style={styles.label}>{short ?? label}</Text></View>
      <Text style={typography.metric}>{value}</Text>
    </View>)}
  </View>;
}
const styles=StyleSheet.create({
  row:{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm},
  stat:{flexBasis:80,flexGrow:1,flexShrink:1,gap:2},stacked:{flexBasis:'100%'},
  divided:{borderLeftWidth:StyleSheet.hairlineWidth,borderLeftColor:colors.divider,paddingLeft:spacing.sm},
  labelRow:{flexDirection:'row',alignItems:'center',gap:spacing.xs},
  label:{...typography.overline,flexShrink:1,letterSpacing:0.4},
});
