import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { Button, InlineStatus } from '../components/ui';
import { deletionStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';

/** Shown instead of the whole app while an account is deleted, and after a failure (UI7 §6). */
export function DeletionScreen() {
  const auth = useAuth(), insets = useSafeAreaInsets();
  const failure = auth.deletion?.state === 'failed' ? auth.deletion.message : null;
  return <ScrollView testID="deletion" contentContainerStyle={[styles.root, {paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl}]} style={styles.background}>
    <StatusBar barStyle="dark-content" />
    {failure === null ? <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${t.running} ${t.stay}`} style={styles.running}>
      <ActivityIndicator color={colors.primary} /><Text style={typography.title}>{t.running}</Text><Text style={typography.body}>{t.stay}</Text></View>
    : <>
      <Text accessibilityRole="header" style={typography.title}>{t.failedTitle}</Text>
      <InlineStatus kind="error" message={failure} />
      <Text style={typography.body}>{t.failed}</Text>
      <Button title={t.retry} variant="danger" busy={auth.busy} onPress={() => void auth.retryDeletion()} />
      <Button title={t.leave} variant="secondary" disabled={auth.busy} onPress={() => void auth.leaveDeletion()} />
    </>}
  </ScrollView>;
}
const styles = StyleSheet.create({background: {flex: 1, backgroundColor: colors.canvas}, root: {flexGrow: 1, justifyContent: 'center', gap: spacing.lg, paddingHorizontal: spacing.xl}, running: {alignItems: 'center', gap: spacing.md}});
