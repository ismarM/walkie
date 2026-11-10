import { StyleSheet } from 'react-native';

export const colors = {
  forest: '#193d29', primary: '#254f36', canvas: '#f4f7f2', surface: '#ffffff',
  soft: '#edf3e9', text: '#24392d', muted: '#394b3c', border: '#61745c',
  divider: '#d6e2d4', error: '#982121', warning: '#fff6df', disabled: '#657065',
};
export const spacing = {xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32};
export const radii = {control: 12, card: 20};
export const typography = StyleSheet.create({
  title: {fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.forest},
  section: {fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.forest},
  heading: {fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.forest},
  body: {fontSize: 16, lineHeight: 24, color: colors.text},
  caption: {fontSize: 14, lineHeight: 20, color: colors.muted},
});
