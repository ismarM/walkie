import { StyleSheet, Text, TextInput } from 'react-native';
import { Button, Card, InlineStatus } from '../components/ui';
import { createStrings as t } from '../strings';
import { colors, radii, spacing, typography } from '../theme';
import type { PlannerSave } from './use-planner-save';

/** "Shrani v Moje poti" under the Planner's result (UI1 §3.5), in the words the Create screen already uses. */
export function PlannerSaveCard({save}: {save: PlannerSave}) {
  const {editing} = save;
  return <Card><Text accessibilityRole="header" style={typography.heading}>{t.saveHeading}</Text>
    {editing && <Text style={typography.caption}>{t.editing(editing.name, editing.revision)}</Text>}
    <TextInput accessibilityLabel={t.name} value={save.name} maxLength={100} onChangeText={save.setName} style={styles.input} />
    <Button title={editing ? t.saveChanges : t.saveHeading} icon="content-save-outline" disabled={!save.canSave} onPress={() => void save.save()} />
    {editing && <Button title={t.saveCopy} variant="secondary" icon="content-copy" disabled={!save.canSave} onPress={() => void save.save(true)} />}
    {save.saved && editing && <InlineStatus icon="check-circle-outline" message={t.saved(editing.revision)} />}
    {save.error && <InlineStatus kind="error" message={save.error} />}
  </Card>;
}
const styles = StyleSheet.create({
  input: {...typography.body, minHeight: 48, borderWidth: 1, borderColor: colors.divider, borderRadius: radii.control, backgroundColor: colors.canvas,
    paddingHorizontal: spacing.md, paddingVertical: 10},
});
