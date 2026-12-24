import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LngLat } from '@walkie/shared';
import { traceOf } from '../catalogue/route-trace';
import { colors } from '../theme';

/** The route's own line as a small drawing (decorative; the card's text carries the information). */
export const RouteTrace = memo(function RouteTrace({overview, width, height, tone = 'light', maxPoints, pad}: {
  /** Encoded overview, or the points of a saved plan or a recorded track (keep the array identity stable). */
  overview: string | readonly LngLat[]; width: number; height: number; tone?: 'light' | 'dark'; maxPoints?: number; pad?: number;
}) {
  const trace = useMemo(() => traceOf(overview, width, height, pad, maxPoints), [overview, width, height, pad, maxPoints]);
  const line = tone === 'light' ? colors.route : colors.onForest;
  if (!trace) return <View style={{width, height}} />;
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{width, height}} pointerEvents="none" testID="route-trace">
    {trace.segments.map((s, i) => <View key={i} style={[styles.segment, {left: s.x, top: s.y - 1.25, width: s.length + 0.8, backgroundColor: line, transform: [{rotate: `${s.angleDeg}deg`}]}]} />)}
    <View style={[styles.dot, {left: trace.start.x - 4, top: trace.start.y - 4, backgroundColor: colors.leaf, borderColor: colors.surface}]} />
    <View style={[styles.dot, {left: trace.end.x - 4, top: trace.end.y - 4, backgroundColor: tone === 'light' ? colors.forest : colors.onForest, borderColor: tone === 'light' ? colors.surface : colors.forest}]} />
  </View>;
});
const styles = StyleSheet.create({
  segment: {position: 'absolute', height: 2.5, borderRadius: 1.25},
  dot: {position: 'absolute', width: 8, height: 8, borderRadius: 4, borderWidth: 1.5},
});
