import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { Icon, InlineStatus } from '../components/ui';
import { authStrings as t } from '../strings';
import { colors, radii, spacing } from '../theme';
import { useAuth } from './AuthProvider';

export function Field({label, style, ...input}: TextInputProps & {label: string; ref?: Ref<TextInputInstance>}) {
  return <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.muted} {...input} style={[styles.input, style]} />;
}
/** A password with the eye that shows it. It is hidden again whenever the field is opened anew. */
export function PasswordField({label = t.password, hint, ...input}: Omit<TextInputProps, 'secureTextEntry'> & {label?: string; hint?: string; ref?: Ref<TextInputInstance>}) {
  const [shown, setShown] = useState(false);
  return <View>
    <Field label={label} placeholder={hint ?? label} autoCapitalize="none" autoCorrect={false} {...input} secureTextEntry={!shown} style={styles.password} />
    <Pressable accessibilityRole="button" accessibilityLabel={shown ? t.hidePassword : t.showPassword} onPress={() => setShown(value => !value)} style={({pressed}) => [styles.eye, pressed && {opacity: 0.6}]}>
      <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={24} color={colors.muted} />
    </Pressable>
  </View>;
}
/** The outcome of the last account action, next to the button that caused it. */
export function AuthFeedback() {
  const auth = useAuth();
  return <>{auth.error && <InlineStatus kind="error" message={auth.error} />}{auth.notice && <InlineStatus icon="check-circle-outline" message={auth.notice} />}</>;
}
const styles = StyleSheet.create({
  input: {minHeight: 54, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: 16, color: colors.text, backgroundColor: colors.surface},
  password: {paddingRight: 56}, eye: {position: 'absolute', right: 2, top: 0, bottom: 0, width: 50, minHeight: 48, alignItems: 'center', justifyContent: 'center'},
});
