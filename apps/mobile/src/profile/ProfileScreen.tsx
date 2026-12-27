import { useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXPERIENCE_LABELS, HIKE_LENGTH_LABELS, HIKING_AREA_LABELS, PACE_LABELS } from '@walkie/shared';
import { DeleteAccountSheet } from '../account/DeleteAccountSheet';
import { useAuth } from '../auth/AuthProvider';
import { AuthFeedback, Field } from '../auth/fields';
import { Sheet } from '../components/Sheet';
import { Button, Card, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { authStrings, profileStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { PrivacySheet, SourcesSheet } from './AboutSheets';
import { useHikerProfile } from './HikerProfileProvider';
import { WalkingStyleScreen } from './WalkingStyleScreen';

type Open = 'account' | 'walking' | 'privacy' | 'sources' | 'delete';

/** "Profil" (UI7 §5): the account and the four answers. */
export function ProfileScreen({onBrowseRemote}: {/** UI4: the gRPC screen "Poti s spleta". */ onBrowseRemote: () => void}) {
  const auth = useAuth(), hiker = useHikerProfile(), insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Open | null>(null);
  const {answers} = hiker, email = auth.user?.email ?? '', name = auth.user?.displayName?.trim() || t.noName;
  const initials = (auth.user?.displayName?.trim() || email).split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('sl-SI') ?? '').join('');
  const show = (next: Open) => { auth.clear(); setOpen(next); }, close = () => { auth.clear(); setOpen(null); };
  const side = {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)};
  return <View style={styles.root}>
    <ScrollView testID="profile" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
      <View style={styles.overscroll} />
      <ForestHeader style={[styles.header, side]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t.account}: ${name}, ${email}`} onPress={() => show('account')} style={({pressed}) => [styles.person, pressed && styles.pressed]}>
          {auth.user?.photoURL ? <Image source={{uri: auth.user.photoURL}} accessible={false} style={styles.avatar} />
            : <View style={[styles.avatar, styles.initials]}><Text style={styles.initialsText}>{initials}</Text></View>}
          <View style={styles.grow}><Text style={styles.name}>{name}</Text><Text style={styles.email}>{email}</Text></View>
          <Icon name="chevron-right" size={24} color={colors.onForestMuted} />
        </Pressable>
      </ForestHeader>
      <View style={[styles.body, side]}>
        <Rows>
          <Row title={t.pace} value={PACE_LABELS[answers.pace ?? 'standard'].name} onPress={() => show('walking')} />
          <Row title={t.lengthShort} value={answers.hikeLength ? HIKE_LENGTH_LABELS[answers.hikeLength].name : t.unset} onPress={() => show('walking')} />
          <Row title={t.experience} value={answers.experience ? EXPERIENCE_LABELS[answers.experience] : t.unset} onPress={() => show('walking')} />
          <Row title={t.areas} value={answers.preferredAreas.map(area => HIKING_AREA_LABELS[area].name).join(', ') || t.unset} onPress={() => show('walking')} />
        </Rows>
        {hiker.pending && <InlineStatus icon="cloud-sync-outline" message={t.pending} />}
        <Rows>
          <Row title={t.privacy} onPress={() => show('privacy')} />
          <Row title={t.sources} onPress={() => show('sources')} />
          <Row title={t.remote} onPress={onBrowseRemote} />
        </Rows>
        {open === null && <AuthFeedback />}
        <Rows>
          <Row title={t.logout} disabled={auth.busy} onPress={() => void auth.logout()} />
          <Row title={t.remove} danger disabled={auth.busy} onPress={() => show('delete')} />
        </Rows>
      </View>
    </ScrollView>
    {open === 'account' && <AccountSheet onClose={close} />}
    {open === 'privacy' && <PrivacySheet onClose={close} />}
    {open === 'sources' && <SourcesSheet onClose={close} />}
    {open === 'delete' && <DeleteAccountSheet onClose={close} />}
    <Modal visible={open === 'walking'} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      {open === 'walking' && <WalkingStyleScreen initial={answers} onSave={hiker.save} onClose={close} />}
    </Modal>
  </View>;
}
function AccountSheet({onClose}: {onClose: () => void}) {
  const auth = useAuth();
  const [name, setName] = useState(auth.user?.displayName ?? '');
  const providers = auth.user?.providerData.map(p => p.providerId) ?? [];
  const ways = [providers.includes('google.com') && t.ways.google, providers.includes('password') && t.ways.password].filter(Boolean).join(', ');
  return <Sheet testID="account-sheet" title={t.account} closeLabel={t.close} onClose={onClose}>
    <View style={styles.group}>
      <Text style={typography.heading}>{authStrings.name}</Text>
      <Field label={authStrings.name} value={name} onChangeText={setName} maxLength={80} autoComplete="name" editable={!auth.busy} />
      <Button title={t.saveName} busy={auth.busy} onPress={() => void auth.saveName(name)} />
    </View>
    <AuthFeedback />
    <View style={styles.group}>
      <Text selectable style={typography.body}>{auth.user?.email}</Text>
      {ways !== '' && <Text style={typography.caption}>{t.signedInWith(ways)}</Text>}
      {providers.includes('password') && <Button title={t.newPassword} variant="secondary" disabled={auth.busy} onPress={() => void auth.reset(auth.user?.email ?? '')} />}
    </View>
  </Sheet>;
}
const Rows = ({children}: {children: ReactNode}) => <Card style={styles.rows}>{children}</Card>;
function Row({title, value, danger, disabled, onPress}: {title: string; value?: string; danger?: boolean; disabled?: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={value ? `${title}: ${value}` : title} accessibilityState={{disabled: !!disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.row, pressed && styles.pressed]}>
    <Text style={[styles.rowTitle, value === undefined && styles.grow, danger && styles.danger]}>{title}</Text>
    {value !== undefined && <Text style={styles.value}>{value}</Text>}
    <Icon name="chevron-right" size={20} color={colors.muted} />
  </Pressable>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas}, scroll: {flexGrow: 1, paddingBottom: spacing.xxl}, grow: {flex: 1}, group: {gap: spacing.sm},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingTop: spacing.md, paddingBottom: 52}, person: {flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 64}, pressed: {opacity: 0.7},
  avatar: {width: 60, height: 60, borderRadius: 30}, initials: {backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center'}, initialsText: {fontSize: 22, fontWeight: '800', color: colors.onForest},
  name: {...typography.title, color: colors.onForest}, email: {...typography.body, color: colors.onForestMuted},
  body: {marginTop: -36, gap: spacing.lg}, rows: {paddingVertical: spacing.xs, gap: 0},
  row: {minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm}, rowTitle: {...typography.body, fontWeight: '600', color: colors.forest},
  value: {...typography.body, color: colors.muted, flex: 1, textAlign: 'right'}, danger: {color: colors.error},
});
