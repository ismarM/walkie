import { Linking, StyleSheet, Text, View } from 'react-native';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, routeFigures } from '@walkie/shared';
import { totalBreakMinutes } from '../route-draft';
import type { InsertionOption } from '../route-stops';
import { newRouteStrings as t, stopStrings, strings } from '../strings';
import { spacing, typography } from '../theme';
import type { RouteDraftSession } from '../use-route-draft';
import { RouteStopsPanel } from './RouteStopsPanel';
import { Sheet } from './Sheet';
import { Button } from './ui';

type Names = (index: number) => string;

/** What can be done with one point (UI6 §3.2). Every move of the list is here too, so nothing needs dragging. */
export function PointSheet({session, index, name, onReplace, onAgain, onClose}: {session: RouteDraftSession; index: number; name: string; onReplace: () => void; onAgain: () => void; onClose: () => void}) {
  const {points} = session.draft, entry = points[index];
  if (!entry) return null;
  const run = (action: () => void) => () => { onClose(); action(); };
  return <Sheet testID="point-sheet" title={t.point(index + 1, name)} closeLabel={t.close} onClose={onClose}>
    <Text style={[typography.caption, styles.numbers]}>{formatSlovenianNumber(entry.point.latitude, 5)}; {formatSlovenianNumber(entry.point.longitude, 5)}</Text>
    <View style={styles.actions}>
      <Button title={t.replace} variant="secondary" icon="swap-horizontal" onPress={run(onReplace)} />
      {index > 0 && <Button title={t.moveUp} variant="secondary" icon="arrow-up" onPress={run(() => session.movePoint(index, index - 1))} />}
      {index < points.length - 1 && <Button title={t.moveDown} variant="secondary" icon="arrow-down" onPress={run(() => session.movePoint(index, index + 1))} />}
      {/* A round route ends at a point it already has; a tap on that pin opens this sheet. */}
      {index < points.length - 1 && <Button title={t.again} variant="secondary" icon="flag-variant-outline" onPress={run(onAgain)} />}
      <Button title={t.remove} variant="secondary" icon="delete-outline" onPress={run(() => session.removePoint(index))} />
    </View>
  </Sheet>;
}

/** A tap on the line: a point in between, or the new end. Several places in between only where the route passes there more than once. */
export function LineTapSheet({options, name, onInsert, onEnd, onClose}: {options: readonly InsertionOption[]; name: Names; onInsert: (index: number) => void; onEnd: () => void; onClose: () => void}) {
  return <Sheet testID="line-sheet" title={t.lineTitle} closeLabel={t.close} onClose={onClose}>
    <View style={styles.actions}>
      {options.map(option => <Button key={option.insertAt} title={options.length === 1 ? t.lineVia : t.lineViaAfter(t.point(option.afterIndex + 1, name(option.afterIndex)))}
        icon="map-marker-path" onPress={() => { onClose(); onInsert(option.insertAt); }} />)}
      <Button title={t.lineEnd} variant="secondary" icon="flag-variant-outline" onPress={() => { onClose(); onEnd(); }} />
    </View>
  </Sheet>;
}

/** "O izračunu": the parts of the route, what the estimates are worth, and the sources. */
export function AboutRouteSheet({session, name, onClose}: {session: RouteDraftSession; name: Names; onClose: () => void}) {
  const route = session.result?.plan.route;
  if (!route) return null;
  const {factor} = routeFigures(route, session.schedule.state.pace), breaks = totalBreakMinutes(session.draft);
  return <Sheet testID="about-sheet" title={t.about} closeLabel={t.close} onClose={onClose}>
    {route.legs && route.legs.length > 1 && <View style={styles.group}>
      <Text accessibilityRole="header" style={typography.heading}>{t.legs}</Text>
      {route.legs.map((leg, i) => <Text key={i} style={typography.body}>
        {t.leg(t.point(i + 1, name(i)), t.point(i + 2, name(i + 1)))}: {formatHikingDistance(leg.distanceMeters)} · ≈ {formatHikingDuration(leg.durationSeconds * factor)}
      </Text>)}
    </View>}
    {breaks > 0 && <Text style={typography.body}>{stopStrings.totalBreaks(breaks)}</Text>}
    <Text style={typography.body}>{strings.providerTimeCaveat}</Text>
    <Text style={typography.body}>{strings.providerElevationCaveat}</Text>
    <Text style={typography.body}>{strings.safety}</Text>
    <Text accessibilityRole="link" style={[typography.caption, styles.link]} onPress={() => { void Linking.openURL('https://openrouteservice.org/'); }}>{strings.routing}</Text>
  </Sheet>;
}

export function StopsSheet({session, onClose}: {session: RouteDraftSession; onClose: () => void}) {
  return <Sheet testID="stops-sheet" title={stopStrings.heading} closeLabel={t.close} onClose={onClose}><RouteStopsPanel session={session} /></Sheet>;
}
const styles = StyleSheet.create({
  actions: {gap: spacing.sm}, group: {gap: spacing.xs}, numbers: {fontVariant: ['tabular-nums']}, link: {textDecorationLine: 'underline', paddingVertical: spacing.sm},
});
