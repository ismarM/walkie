import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';
import { authStrings } from '../strings';
import { colors, spacing, typography } from '../theme';

export function AuthLoading() {
  return <View style={styles.root}><StatusBar barStyle="dark-content" />
    <Text style={typography.display}>Walkie</Text><ActivityIndicator color={colors.primary} /><Text style={typography.body}>{authStrings.loading}</Text></View>;
}
const styles = StyleSheet.create({root: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl, backgroundColor: colors.canvas}});
