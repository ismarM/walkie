import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { EXPERIENCE_LABELS, HIKE_LENGTH_LABELS, HIKING_AREA_LABELS, PACE_LABELS, hasAnyAnswer, homeAnswerLabel } from '@walkie/shared';
import { Icon, type IconName } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { useHikerProfile, type QuestionStep } from './HikerProfileProvider';

/** F5P: the hiker's answers in Profile. Each row opens just that question; nothing here is technical. */
export function HikerProfileCard() {
  const hiker = useHikerProfile();
  const answers = hiker.answers;
  const rows: {key: string; icon: IconName; label: string; value: string | null; step: QuestionStep}[] = [
    {key: 'home', icon: 'map-marker-radius-outline', label: 'Doma', value: homeAnswerLabel(answers.homeRegion), step: 'home'},
    {key: 'areas', icon: 'image-filter-hdr-outline', label: 'Rad hodim', step: 'areas',
      value: answers.preferredAreas.length ? answers.preferredAreas.map(area => HIKING_AREA_LABELS[area].name).join(', ') : null},
    {key: 'experience', icon: 'hiking', label: 'Izkušnje', value: answers.experience && EXPERIENCE_LABELS[answers.experience].name, step: 'experience'},
    {key: 'pace', icon: 'walk', label: 'Običajni tempo', value: answers.pace && `${PACE_LABELS[answers.pace].name} · ${PACE_LABELS[answers.pace].detail}`, step: 'rhythm'},
    {key: 'length', icon: 'timer-sand', label: 'Dolžina pohoda', value: answers.hikeLength && `${HIKE_LENGTH_LABELS[answers.hikeLength].name} · ${HIKE_LENGTH_LABELS[answers.hikeLength].detail}`, step: 'rhythm'},
  ];
  function confirmReset() {
    Alert.alert('Ponastavim personalizacijo?', 'Odgovori se izbrišejo. Shranjeni načrti ostanejo nespremenjeni.', [
      {text: 'Prekliči', style: 'cancel'},
      {text: 'Ponastavi', style: 'destructive', onPress: () => {void hiker.reset();}},
    ]);
  }
  return <View testID="hiker-profile-card" style={[styles.card, elevation.card]}>
    <View style={styles.header}>
      <View style={styles.headerIcon}><Icon name="compass-outline" size={22} color={colors.onForest} /></View>
      <View style={styles.flex}>
        <Text accessibilityRole="header" style={typography.section}>Pohodniški profil</Text>
        <Text style={typography.caption}>Prilagodi predloge poti in privzeti tempo novih načrtov.</Text>
      </View>
    </View>
    {rows.map(row => <Pressable key={row.key} accessibilityRole="button" accessibilityLabel={`${row.label}: ${row.value ?? 'ni izbrano'}`}
      accessibilityHint="Odpre vprašanje za spremembo." onPress={() => hiker.openEditor({mode: 'single', step: row.step})}
      style={({pressed}) => [styles.row, pressed && styles.pressed]}>
      <Icon name={row.icon} size={20} color={colors.leaf} />
      <View style={styles.flex}>
        <Text style={typography.caption}>{row.label}</Text>
        <Text style={[styles.value, !row.value && styles.empty]}>{row.value ?? 'Ni izbrano'}</Text>
      </View>
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Pressable>)}
    {hiker.pending && <View style={styles.sync} accessibilityLiveRegion="polite">
      <Icon name="cloud-sync-outline" size={16} color={colors.amber} />
      <Text style={[typography.caption, styles.flex]}>Shranjeno na tej napravi. Sinhronizacija s tvojim računom čaka na povezavo.</Text>
    </View>}
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={hasAnyAnswer(answers) ? 'Ponovi uvodna vprašanja' : 'Odgovori na uvodna vprašanja'}
        onPress={() => hiker.openEditor({mode: 'all'})} style={({pressed}) => [styles.action, pressed && styles.pressed]}>
        <Icon name="restart" size={18} color={colors.primary} />
        <Text style={styles.actionText}>{hasAnyAnswer(answers) ? 'Ponovi uvodna vprašanja' : 'Odgovori na uvodna vprašanja'}</Text>
      </Pressable>
      {hasAnyAnswer(answers) && <Pressable accessibilityRole="button" accessibilityLabel="Ponastavi personalizacijo" onPress={confirmReset}
        style={({pressed}) => [styles.action, pressed && styles.pressed]}>
        <Text style={styles.resetText}>Ponastavi</Text>
      </Pressable>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.xs},
  header: {flexDirection: 'row', gap: spacing.md, alignItems: 'center', marginBottom: spacing.sm},
  headerIcon: {width: 44, height: 44, borderRadius: 22, backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center'},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.divider},
  value: {...typography.body, fontWeight: '600', color: colors.forest},
  empty: {color: colors.muted, fontWeight: '400'},
  pressed: {opacity: 0.7},
  sync: {flexDirection: 'row', gap: spacing.sm, alignItems: 'center', padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.warning},
  actions: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.sm},
  action: {flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radii.pill, backgroundColor: colors.soft},
  actionText: {fontSize: 14, fontWeight: '700', color: colors.primary},
  resetText: {fontSize: 14, fontWeight: '700', color: colors.error},
});
