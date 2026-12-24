import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors, elevation, radii, spacing, typography } from '../theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Tone = 'green' | 'amber' | 'red' | 'neutral';
const toneColors: Record<Tone, {background: string; foreground: string}> = {
  green: {background: colors.soft, foreground: colors.primary},
  amber: {background: colors.warning, foreground: colors.amber},
  red: {background: colors.errorSoft, foreground: colors.error},
  neutral: {background: colors.canvas, foreground: colors.muted},
};

// Icons are decorative: every control and status keeps its own text or label.
export function Icon({name, size = 20, color = colors.primary}: {name: IconName; size?: number; color?: string}) {
  return <MaterialCommunityIcons name={name} size={size} color={color} accessible={false}
    importantForAccessibility="no" accessibilityElementsHidden />;
}
export function IconChip({name, tone = 'green', size = 40}: {name: IconName; tone?: Tone; size?: number}) {
  return <View style={[styles.iconChip, {width: size, height: size, backgroundColor: toneColors[tone].background}]}>
    <Icon name={name} size={size * 0.52} color={toneColors[tone].foreground} />
  </View>;
}
export function Badge({label, icon, tone = 'green'}: {label: string; icon?: IconName; tone?: Tone}) {
  return <View style={[styles.badge, {backgroundColor: toneColors[tone].background}]}>
    {icon && <Icon name={icon} size={14} color={toneColors[tone].foreground} />}
    <Text style={[styles.badgeText, {color: toneColors[tone].foreground}]}>{label}</Text>
  </View>;
}
export function Button({title, onPress, disabled = false, busy = false, selected, expanded, variant = 'primary', icon, trailingIcon, label}: {
  title: string; /** Accessible name when the title alone does not say which item it acts on. */ label?: string; onPress: () => void; disabled?: boolean; busy?: boolean;
  selected?: boolean; expanded?: boolean; variant?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName; trailingIcon?: IconName;
}) {
  const blocked = disabled || busy;
  const filled = variant === 'primary' || selected;
  const foreground = blocked ? colors.disabledText : filled ? colors.onForest : colors.primary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? title}
    accessibilityState={{disabled: blocked, busy, ...(selected === undefined ? {} : {selected}),
      ...(expanded === undefined ? {} : {expanded})}}
    disabled={blocked} onPress={onPress} style={({pressed}) => [styles.button,
      filled ? styles.primary : variant === 'ghost' ? styles.ghost : styles.secondary,
      filled && !blocked && elevation.card, blocked && styles.disabled, pressed && styles.pressed]}>
    {busy ? <ActivityIndicator size="small" color={foreground} /> : icon && <Icon name={icon} size={20} color={foreground} />}
    <Text style={[styles.buttonText, variant === 'ghost' && styles.ghostText, {color: foreground}]}>{title}</Text>
    {trailingIcon && <Icon name={trailingIcon} size={20} color={foreground} />}
  </Pressable>;
}
export function Card({children, style}: {children: ReactNode; style?: StyleProp<ViewStyle>}) {
  return <View style={[styles.card, elevation.card, style]}>{children}</View>;
}
export function SectionHeader({title, right}: {title: string; right?: ReactNode}) {
  return <View style={styles.sectionHeader}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>{right}
  </View>;
}
// `flat` rows sit inside a grouping card; the default is a self-contained quiet row.
export function Disclosure({title, children, expanded, onToggle, summary, icon, flat = false}: {
  title: string; children: ReactNode; expanded?: boolean; onToggle?: () => void; summary?: string;
  icon?: IconName; flat?: boolean;
}) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const open = expanded ?? localExpanded;
  return <View style={flat ? undefined : styles.disclosure}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded:open}}
      accessibilityHint={summary} onPress={() => onToggle ? onToggle() : setLocalExpanded(value => !value)}
      style={({pressed}) => [styles.disclosureButton, pressed && styles.pressed]}>
      {icon && <IconChip name={icon} size={36} />}
      <View style={styles.disclosureHeading}>
        <Text style={styles.disclosureTitle}>{title}</Text>
        {summary && <Text style={typography.caption}>{summary}</Text>}
      </View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
    </Pressable>
    {open && <View style={[styles.disclosureContent, icon && styles.disclosureIndented]}>{children}</View>}
  </View>;
}
export function FormField({label, hint, ...input}: TextInputProps & {label: string; hint: string}) {
  return <View style={styles.field}>
    <Text style={typography.overline}>{label}</Text>
    <TextInput placeholderTextColor={colors.muted} {...input} style={[styles.input, input.style]} />
    <Text style={typography.caption}>{hint}</Text>
  </View>;
}
export function InlineStatus({message, kind = 'info', label, icon}: {
  message: string; kind?: 'info' | 'error' | 'loading'; label?: string; icon?: IconName;
}) {
  return <View style={[styles.status, kind === 'error' && styles.statusError]}>
    {kind === 'loading' ? <ActivityIndicator color={colors.primary} accessibilityLabel={label} />
      : <Icon name={icon ?? (kind === 'error' ? 'alert-circle-outline' : 'information-outline')} size={20}
        color={kind === 'error' ? colors.error : colors.primary} />}
    <Text accessibilityRole={kind === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite"
      style={[styles.statusText, kind === 'error' && styles.error]}>{message}</Text>
  </View>;
}
// Brand surface shared by both screens: forest green with a faint contour texture.
export function ForestHeader({children, style}: {children: ReactNode; style?: StyleProp<ViewStyle>}) {
  return <View style={[styles.forestHeader, style]}>
    <Image source={require('../../assets/topo.png')} resizeMode="cover" accessible={false} pointerEvents="none"
      style={[styles.headerImage, styles.texture]} />
    {children}
  </View>;
}
const styles = StyleSheet.create({
  iconChip: {borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  badge: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill},
  badgeText: {fontSize: 12, lineHeight: 16, fontWeight: '700'},
  disclosure: {backgroundColor: colors.surface, borderRadius: radii.control,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.divider},
  disclosureButton: {minHeight: 48, minWidth: 48, paddingHorizontal: spacing.md, paddingVertical: 10,
    flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  disclosureHeading: {flex:1, flexShrink:1, gap:2},
  disclosureTitle: {...typography.heading, fontWeight: '600'},
  disclosureContent: {paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm},
  disclosureIndented: {paddingLeft: spacing.md + 36 + spacing.md},
  button: {minWidth: 48, minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center'},
  primary: {backgroundColor: colors.primary, borderColor: colors.primary},
  secondary: {backgroundColor: colors.surface, borderColor: colors.divider},
  ghost: {backgroundColor: 'transparent', borderColor: 'transparent', minHeight: 48, paddingVertical: spacing.sm},
  disabled: {backgroundColor: colors.disabled, borderColor: colors.disabled},
  pressed: {opacity: 0.75},
  buttonText: {fontSize: 16, lineHeight: 22, fontWeight: '700', textAlign: 'center', flexShrink: 1},
  ghostText: {fontSize: 14, lineHeight: 20, fontWeight: '600'},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.md},
  sectionHeader: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm},
  sectionTitle: {...typography.section, flexShrink: 1},
  field: {gap: 6},
  input: {...typography.body, fontWeight: '600', minHeight: 48, backgroundColor: colors.canvas,
    borderWidth: 1, borderColor: colors.divider, borderRadius: radii.control, paddingHorizontal: spacing.md, paddingVertical: 10},
  status: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md,
    borderRadius: radii.control, backgroundColor: colors.soft},
  statusError: {backgroundColor: colors.errorSoft},
  statusText: {...typography.body, flex: 1}, error: {color: colors.error, fontWeight: '600'},
  forestHeader: {backgroundColor: colors.forest, overflow: 'hidden'},
  headerImage: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  texture: {opacity: 0.13},
});
