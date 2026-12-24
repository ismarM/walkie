import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing, typography } from '../theme';
import { Icon } from './ui';

/** Bottom sheet (UI2). Render it only while open, so its fields start from the current values each time.
 * It closes with the button, the backdrop, Android Back or the VoiceOver escape gesture; `onClose` must not change anything. */
export function Sheet({title, closeLabel, onClose, footer, testID, children}: {
  title: string; closeLabel: string; onClose: () => void; footer?: ReactNode; testID?: string; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
      <Pressable accessible={false} importantForAccessibility="no" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View testID={testID} accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, {marginTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg}]}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={({pressed}) => [styles.close, pressed && {opacity: 0.7}]}>
            <Icon name="close" size={24} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.content}>{children}</ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(18,48,31,0.55)'},
  sheet: {flexShrink: 1, backgroundColor: colors.surface, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero, paddingTop: spacing.lg},
  head: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.xl, paddingRight: spacing.md},
  title: {...typography.title, flex: 1}, close: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  scroll: {flexShrink: 1}, content: {paddingHorizontal: spacing.xl, paddingVertical: spacing.md, gap: spacing.lg},
  footer: {paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.sm},
});
