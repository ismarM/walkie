import { useEffect, useRef } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { Button, InlineStatus } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { newRouteStrings, prepStrings as t } from '../strings';
import { colors, radii, spacing, typography } from '../theme';

/** How one plan kind is saved. The rules (copies, conflicts, deleted plans) stay with each session. */
export type PreparationSave = {
  /** Changes with every successful save; null while the plan is unsaved. */
  version: string | null;
  /** False only when the stored plan is exactly what is on the screen. */
  dirty: boolean;
  name: string; setName: (name: string) => void; canSave: boolean; busy: boolean; error: string | null; save: (copy: boolean) => void;
};
export function SaveSheet({save, onSaved, onClose}: {save: PreparationSave; onSaved: () => void; onClose: () => void}) {
  // Also closes after a save that went through a conflict question, which answers later than the button.
  const opened = useRef(save.version);
  useEffect(() => { if (save.version !== opened.current) onSaved(); }, [save.version]);
  const disabled = !save.canSave || !save.name.trim();
  return <Sheet testID="save-sheet" title={t.saveSheet} closeLabel={t.close} onClose={onClose} footer={<>
    {save.error && <InlineStatus kind="error" message={save.error} />}
    <Button title={save.version ? newRouteStrings.saveChanges : newRouteStrings.saveHeading} busy={save.busy} disabled={disabled} onPress={() => save.save(false)} />
    {save.version && <Button title={newRouteStrings.saveCopy} variant="secondary" disabled={disabled || save.busy} onPress={() => save.save(true)} />}
  </>}>
    <Text style={typography.overline}>{newRouteStrings.name}</Text>
    <TextInput accessibilityLabel={newRouteStrings.name} value={save.name} maxLength={100} onChangeText={save.setName} style={styles.input} />
  </Sheet>;
}
const styles = StyleSheet.create({
  input: {...typography.body, minHeight: 48, borderWidth: 1, borderColor: colors.divider, borderRadius: radii.control, backgroundColor: colors.canvas, paddingHorizontal: spacing.md, paddingVertical: 10},
});
