import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Frame } from './replay';
import type { LngLat } from './tiles';

// The engine-independent LAST fallback (spec §4.1 "line-only"): the route and the F7 position drawn with plain native Views, no WebView, no
// map, no tiles. It still works when the 3D engine crashed or the pack is missing. It shows no basemap and says so.
export const projectLine = (line: readonly LngLat[], width: number, height: number, pad = 16) => {
  const lat0 = line.reduce((s, p) => s + p[1], 0) / line.length, k = Math.cos((lat0 * Math.PI) / 180);
  const xs = line.map(p => p[0] * k), ys = line.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((width - 2 * pad) / Math.max(1e-9, maxX - minX), (height - 2 * pad) / Math.max(1e-9, maxY - minY));
  const proj = (lon: number, lat: number) => ({x: pad + (lon * k - minX) * scale, y: height - pad - (lat - minY) * scale});
  return {proj, points: line.map(p => proj(p[0], p[1]))};
};

export function LineOnlyCanvas({line, frame, width = 320, height = 360, note}: {line: readonly LngLat[]; frame: Frame | null; width?: number; height?: number; note: string}) {
  const {segments, dot} = useMemo(() => {
    const step = Math.max(1, Math.ceil(line.length / 140));
    const sampled = line.filter((_, i) => i % step === 0 || i === line.length - 1);
    const {points, proj} = projectLine(sampled, width, height);
    const segs = points.slice(1).map((p, i) => {
      const a = points[i]!, dx = p.x - a.x, dy = p.y - a.y, len = Math.hypot(dx, dy);
      return {left: (a.x + p.x) / 2 - len / 2, top: (a.y + p.y) / 2 - 2, width: len + 1, angle: Math.atan2(dy, dx)};
    });
    return {segments: segs, dot: frame ? proj(frame.longitude, frame.latitude) : null};
  }, [line, width, height, frame]);
  return <View style={[styles.box, {width, height}]} testID="line-only-canvas" accessible accessibilityLabel={`Route line without map. ${frame?.remainingMeters != null ? `Remaining ${Math.round(frame.remainingMeters)} metres.` : ''}`}>
    {segments.map((s, i) => <View key={i} style={[styles.seg, {left: s.left, top: s.top, width: s.width, transform: [{rotate: `${s.angle}rad`}]}]} />)}
    {dot && <View style={[styles.dot, {left: dot.x - 9, top: dot.y - 9}]} testID="line-only-position" />}
    <Text style={styles.note}>{note}</Text>
  </View>;
}
const styles = StyleSheet.create({
  box: {backgroundColor: '#e8efe3', borderRadius: 12, overflow: 'hidden', alignSelf: 'center'},
  seg: {position: 'absolute', height: 4, borderRadius: 2, backgroundColor: '#1f7a3d'},
  dot: {position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff', borderWidth: 4, borderColor: '#e0561b'},
  note: {position: 'absolute', left: 8, right: 8, bottom: 6, fontSize: 11, color: '#566a5b', textAlign: 'center'},
});
