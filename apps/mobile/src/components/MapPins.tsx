import { StyleSheet, Text, View } from 'react-native';
import { colors, elevation } from '../theme';
import { Icon } from './ui';

// Marker artwork shared by the planner map and the preparation preview.
export function StartPin() {
  return <View style={[styles.pin, styles.start, elevation.card]}><View style={styles.core} /></View>;
}
export function EndPin() {
  return <View style={[styles.pin, styles.end, elevation.card]}><Icon name="flag-variant" size={16} color={colors.onForest} /></View>;
}
// F3: numbered intermediate point, shared by the Create map and the 3D preview.
export function ViaPin({number}: {number: number}) {
  return <View style={[styles.pin, styles.via, elevation.card]}><Text style={styles.viaText}>{number}</Text></View>;
}
const styles = StyleSheet.create({
  pin: {width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: colors.surface},
  start: {backgroundColor: colors.surface, borderColor: colors.route}, end: {backgroundColor: colors.forest},
  core: {width: 12, height: 12, borderRadius: 6, backgroundColor: colors.route},
  via: {backgroundColor: colors.route},
  viaText: {fontSize: 13, lineHeight: 16, fontWeight: '800', color: colors.onForest},
});
