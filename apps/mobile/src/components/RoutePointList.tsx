import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { dropIndex, type RowLayout } from '../new-route-map';
import { newRouteStrings as t } from '../strings';
import { colors, elevation, spacing, typography } from '../theme';
import { NumberPin } from './MapPins';
import { Icon } from './ui';

export type PointRow = {id: string; name: string; detail: string | null};
type Props = {
  rows: readonly PointRow[]; onOpen: (index: number) => void; onMove: (from: number, to: number) => void; onRemove: (index: number) => void;
  /** The list must not scroll while a row is dragged. */
  onDragging: (dragging: boolean) => void;
};
type Drag = {from: number; to: number};

/** UI6 §3.1: the points in order. The handle drags a row; the same moves are on the sheet of a point and in the VoiceOver actions. */
export function RoutePointList({rows, onOpen, onMove, onRemove, onDragging}: Props) {
  const layouts = useRef<(RowLayout | undefined)[]>([]);
  const offset = useRef(new Animated.Value(0)).current;
  const [drag, setDrag] = useState<Drag | null>(null);
  const change = (next: Drag | null) => { setDrag(next); onDragging(next !== null); };
  layouts.current.length = rows.length;
  return <View>{rows.map((row, index) => <Row key={row.id} row={row} index={index} count={rows.length} offset={drag?.from === index ? offset : null}
    shift={!drag || drag.from === index ? 0 : index > drag.from && index <= drag.to ? -1 : index < drag.from && index >= drag.to ? 1 : 0}
    shiftBy={drag ? layouts.current[drag.from]?.height ?? 0 : 0}
    onLayout={layout => { layouts.current[index] = layout; }} onOpen={() => onOpen(index)} onMove={to => onMove(index, to)} onRemove={() => onRemove(index)}
    onStart={() => { offset.setValue(0); change({from: index, to: index}); }}
    onDrag={dy => { offset.setValue(dy); const to = dropIndex(layouts.current, index, dy); setDrag(value => value?.to === to ? value : {from: index, to}); }}
    onEnd={dy => { change(null); offset.setValue(0); if (dy !== null) onMove(index, dropIndex(layouts.current, index, dy)); }} />)}</View>;
}

function Row({row, index, count, offset, shift, shiftBy, onLayout, onOpen, onMove, onRemove, onStart, onDrag, onEnd}: {
  row: PointRow; index: number; count: number; offset: Animated.Value | null; shift: number; shiftBy: number; onLayout: (layout: RowLayout) => void;
  onOpen: () => void; onMove: (to: number) => void; onRemove: () => void; onStart: () => void; onDrag: (dy: number) => void; onEnd: (dy: number | null) => void;
}) {
  const handlers = useRef({onStart, onDrag, onEnd}); handlers.current = {onStart, onDrag, onEnd};
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => handlers.current.onStart(), onPanResponderMove: (_event, gesture) => handlers.current.onDrag(gesture.dy),
    onPanResponderRelease: (_event, gesture) => handlers.current.onEnd(gesture.dy), onPanResponderTerminate: () => handlers.current.onEnd(null),
  }), []);
  const actions = [...(index > 0 ? [{name: 'up', label: t.moveUp}] : []), ...(index < count - 1 ? [{name: 'down', label: t.moveDown}] : []), {name: 'remove', label: t.remove}];
  return <Animated.View onLayout={event => onLayout(event.nativeEvent.layout)}
    style={[styles.row, index > 0 && styles.divided, offset ? [styles.dragged, elevation.floating, {transform: [{translateY: offset}]}] : {transform: [{translateY: shift * shiftBy}]}]}>
    <Pressable testID="route-point" accessibilityRole="button" accessibilityLabel={[t.point(index + 1, row.name), row.detail].filter(Boolean).join(', ')} accessibilityHint={t.pointHint}
      accessibilityActions={actions} onAccessibilityAction={event => {
        const {actionName} = event.nativeEvent;
        if (actionName === 'up') onMove(index - 1); else if (actionName === 'down') onMove(index + 1); else if (actionName === 'remove') onRemove();
      }} onPress={onOpen} style={({pressed}) => [styles.main, pressed && styles.pressed]}>
      <NumberPin number={index + 1} small />
      <View style={styles.text}>
        <Text style={typography.heading} numberOfLines={2}>{row.name}</Text>
        {row.detail && <Text style={typography.caption}>{row.detail}</Text>}
      </View>
    </Pressable>
    {count > 1 && <View testID={`drag-${index}`} {...pan.panHandlers} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.handle}>
      <Icon name="drag-horizontal-variant" size={26} color={colors.muted} />
    </View>}
  </Animated.View>;
}
const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface}, divided: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider},
  dragged: {zIndex: 2, borderRadius: 14}, main: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: spacing.xs},
  text: {flex: 1}, handle: {width: 48, minHeight: 52, alignItems: 'center', justifyContent: 'center'}, pressed: {opacity: 0.6},
});
