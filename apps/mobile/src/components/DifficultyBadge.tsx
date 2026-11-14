import { StyleSheet, Text, View } from 'react-native';
import type { RouteDifficulty } from '../home-routes';
import { colors } from '../theme';
import { Icon } from './ui';

const levels = {
  easy: {label: 'Lahka', color: colors.primary, background: colors.soft, bars: 2},
  demanding: {label: 'Zahtevna', color: colors.amber, background: colors.warning, bars: 3},
  'very-demanding': {label: 'Zelo zahtevna', color: colors.error, background: colors.errorSoft, bars: 4},
  unknown: {label: 'Neocenjeno', color: colors.muted, background: colors.canvas, bars: 0},
};

export function DifficultyBadge({difficulty, inline = false}: {difficulty: RouteDifficulty; inline?: boolean}) {
  const tone = levels[difficulty.level];
  return <View accessible accessibilityLabel={`Zahtevnost: ${tone.label}${difficulty.level === 'unknown' ? '. Vir ne navaja zanesljive ocene.' : `. Po viru: ${difficulty.classification}.`}`}
    style={[styles.badge, {backgroundColor: inline ? 'transparent' : tone.background}]}>
    {tone.bars ? <View style={styles.bars} accessible={false} accessibilityElementsHidden importantForAccessibility="no">
      {[0, 1, 2, 3].map(index => <View key={index} style={{width: 3, height: 4 + index * 3, borderRadius: 1.5,
        backgroundColor: tone.color, opacity: index < tone.bars ? 1 : 0.22}} />)}
    </View> : <Icon name="help-circle-outline" size={14} color={tone.color} />}
    <Text style={[styles.label, {color: tone.color}]}>{tone.label}</Text>
  </View>;
}
const styles = StyleSheet.create({
  badge: {flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 18},
  bars: {flexDirection: 'row', gap: 2, alignItems: 'flex-end', height: 13},
  label: {fontSize: 11, lineHeight: 15, fontWeight: '700', flexShrink: 1},
});
