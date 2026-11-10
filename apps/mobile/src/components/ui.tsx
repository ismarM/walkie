import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radii, spacing, typography } from '../theme';

export function Button({title, onPress, disabled = false, busy = false, selected, expanded, variant = 'primary'}: {
  title: string; onPress: () => void; disabled?: boolean; busy?: boolean;
  selected?: boolean; expanded?: boolean; variant?: 'primary' | 'secondary';
}) {
  const blocked = disabled || busy;
  const filled = variant === 'primary' || selected;
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{disabled: blocked, busy, ...(selected === undefined ? {} : {selected}),
      ...(expanded === undefined ? {} : {expanded})}}
    disabled={blocked} onPress={onPress} style={({pressed}) => [styles.button,
      filled ? styles.primary : styles.secondary, blocked && styles.disabled, pressed && styles.pressed]}>
    <Text style={[styles.buttonText, (filled || blocked) && styles.light]}>{title}</Text>
  </Pressable>;
}
export function Card({children}: {children: ReactNode}) {
  return <View style={styles.card}>{children}</View>;
}
export function FormField({label, hint, ...input}: TextInputProps & {label: string; hint: string}) {
  return <View style={styles.field}>
    <Text style={typography.heading}>{label}</Text>
    <TextInput {...input} style={[styles.input, input.style]} />
    <Text style={typography.caption}>{hint}</Text>
  </View>;
}
export function InlineStatus({message, kind = 'info', label}: {
  message: string; kind?: 'info' | 'error' | 'loading'; label?: string;
}) {
  return <View style={styles.status}>
    {kind === 'loading' && <ActivityIndicator color={colors.primary} accessibilityLabel={label} />}
    <Text accessibilityRole={kind === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite"
      style={[typography.body, kind === 'error' && styles.error]}>{message}</Text>
  </View>;
}
const styles = StyleSheet.create({
  button: {minWidth: 48, minHeight: 48, borderRadius: radii.control, borderWidth: 1,
    padding: spacing.md, alignItems: 'center', justifyContent: 'center'},
  primary: {backgroundColor: colors.primary, borderColor: colors.primary},
  secondary: {backgroundColor: colors.surface, borderColor: colors.border},
  disabled: {backgroundColor: colors.disabled, borderColor: colors.disabled},
  pressed: {opacity: 0.8}, buttonText: {...typography.body, fontWeight: '700', textAlign: 'center'},
  light: {color: colors.surface},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.divider, gap: spacing.lg},
  field: {gap: spacing.sm}, input: {...typography.body, minHeight: 48,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radii.control, padding: spacing.md},
  status: {gap: spacing.sm}, error: {color: colors.error},
});
