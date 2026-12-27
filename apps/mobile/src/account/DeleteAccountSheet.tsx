import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { AuthFeedback, PasswordField } from '../auth/fields';
import { Sheet } from '../components/Sheet';
import { Button, InlineStatus } from '../components/ui';
import { useOptionalHike } from '../hike/HikeProvider';
import { deletionStrings as t, profileStrings } from '../strings';
import { spacing, typography } from '../theme';

/** "Izbriši račun": what goes, and who asks for it (UI7 §6). The deletion itself lives in AuthProvider. */
export function DeleteAccountSheet({onClose}: {onClose: () => void}) {
  const auth = useAuth(), phase = useOptionalHike()?.snapshot.phase;
  const [password, setPassword] = useState('');
  const has = (provider: string) => auth.user?.providerData.some(p => p.providerId === provider) ?? false;
  const hiking = phase === 'running' || phase === 'paused' || phase === 'restorable';
  return <Sheet testID="delete-account" title={t.title} closeLabel={profileStrings.close} onClose={onClose}>
    <View style={styles.group}>
      <Text style={typography.body}>{t.what}</Text>
      {t.items.map(item => <Text key={item} style={typography.body}>{`• ${item}`}</Text>)}
      <Text style={typography.body}>{t.final}</Text>
    </View>
    {hiking ? <InlineStatus kind="error" message={t.hike} /> : <>
      <AuthFeedback />
      {has('password') && <View style={styles.group}>
        <Text style={typography.heading}>{t.confirmPassword}</Text>
        <PasswordField value={password} onChangeText={setPassword} editable={!auth.busy} autoComplete="current-password" />
        <Button title={t.byPassword} variant="danger" busy={auth.busy} onPress={() => void auth.deleteAccount({password})} />
      </View>}
      {has('google.com') && <View style={styles.group}>
        <Text style={typography.heading}>{t.confirmGoogle}</Text>
        <Button title={t.byGoogle} variant="danger" busy={auth.busy} onPress={() => void auth.deleteAccount('google')} />
      </View>}
    </>}
  </Sheet>;
}
const styles = StyleSheet.create({group: {gap: spacing.sm}});
