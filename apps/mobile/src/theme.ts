import { Platform, StyleSheet } from 'react-native';

export const colors = {
  forest: '#193d29', forestDeep: '#12301f', primary: '#254f36', route: '#1f7a3d', leaf: '#3f8f55',
  canvas: '#f4f7f2', surface: '#ffffff', soft: '#edf3e9', mint: '#dcebd7',
  text: '#24392d', muted: '#566a5b', border: '#61745c', divider: '#e1e9dd',
  error: '#982121', errorSoft: '#fbeceb', warning: '#fff6df', amber: '#8a5a00', amberLine: '#f0d79a',
  disabled: '#dfe6dc', disabledText: '#6d7a6e',
  onForest: '#ffffff', onForestMuted: '#cfe0d1', glass: 'rgba(255,255,255,0.14)', glassLine: 'rgba(255,255,255,0.28)',
};
export const spacing = {xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32};
export const radii = {control: 14, card: 22, hero: 26, pill: 999};
// Restrained depth: one soft card shadow and one stronger shadow for floating controls.
export const elevation = StyleSheet.create({
  card: Platform.select({
    android: {elevation: 2},
    default: {shadowColor: '#0f2a1b', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: {width: 0, height: 6}},
  })!,
  floating: Platform.select({
    android: {elevation: 6},
    default: {shadowColor: '#0f2a1b', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: {width: 0, height: 8}},
  })!,
});
export const typography = StyleSheet.create({
  display: {fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.5, color: colors.forest},
  title: {fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  section: {fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.3, color: colors.forest},
  heading: {fontSize: 16, lineHeight: 21, fontWeight: '700', color: colors.forest},
  body: {fontSize: 15, lineHeight: 22, color: colors.text},
  caption: {fontSize: 13, lineHeight: 18, color: colors.muted},
  overline: {fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted},
  metric: {fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, color: colors.forest, fontVariant: ['tabular-nums']},
});
