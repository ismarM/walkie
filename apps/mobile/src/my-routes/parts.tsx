import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LngLat } from '@walkie/shared';
import { Button, Icon, InlineStatus, type IconName } from '../components/ui';
import { STATUS_TEXT, type LineStatus } from '../components/RouteStatusChip';
import { RouteTrace } from '../components/RouteTrace';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';

// Shared building blocks of the three "Moje poti" tabs.
const THUMB = 64;
export function Thumb({line, photo, icon = 'map-marker-path'}: {line?: string | readonly LngLat[] | undefined; photo?: number | undefined; icon?: IconName}) {
  return <View style={styles.thumb}>
    {photo ? <Image source={photo} resizeMode="cover" accessible={false} style={styles.photo} />
      : line && line.length > 1 ? <RouteTrace overview={line} width={THUMB} height={THUMB} pad={9} />
        : <Icon name={icon} size={26} color={colors.muted} />}
  </View>;
}
export function StatusLabel({status}: {status: LineStatus}) {
  return <View style={styles.chip}><Text style={styles.chipText}>{STATUS_TEXT[status].label}</Text></View>;
}
/** One route: the row is one button; `action` (menu, heart) is a separate target beside it. */
export function RouteRow({thumb, title, figures, note, warning, status = null, first, label, spoken, onPress, expanded, action, testID}: {
  thumb: ReactNode; title: string; figures?: string | undefined; note?: string | undefined; warning?: string | undefined; status?: LineStatus | null; first: boolean;
  label: string; spoken?: string | undefined; onPress?: () => void; expanded?: boolean; action?: ReactNode; testID?: string;
}) {
  const content = <>{thumb}<View style={styles.text}>
    <Text style={typography.heading}>{title}</Text>
    {figures ? <Text style={styles.figures}>{figures}</Text> : null}
    {note ? <Text style={typography.caption}>{note}</Text> : null}
    {status && <StatusLabel status={status} />}
    {warning ? <Text testID={testID && `${testID}-warning`} style={styles.warning}>{warning}</Text> : null}
  </View></>;
  return <View testID={testID} style={[styles.row, !first && styles.divided]}>
    {onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} {...(spoken ? {accessibilityValue: {text: spoken}} : {})}
      {...(expanded === undefined ? {} : {accessibilityState: {expanded}})} onPress={onPress}
      style={({pressed}) => [styles.main, pressed && styles.pressed]}>{content}
      {expanded !== undefined && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={24} color={colors.muted} />}
    </Pressable> : <View style={styles.main}>{content}</View>}
    {action}
  </View>;
}
export function IconAction({icon, label, onPress, disabled = false, selected, color = colors.muted}: {icon: IconName; label: string; onPress: () => void; disabled?: boolean; selected?: boolean; color?: string}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled, ...(selected === undefined ? {} : {selected})}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.action, (pressed || disabled) && styles.pressed]}><Icon name={icon} size={26} color={color} /></Pressable>;
}
export function EmptyState({icon, text, onFind}: {icon: IconName; text: string; onFind?: () => void}) {
  return <View style={styles.empty} testID="my-routes-empty">
    <View style={styles.emptyIcon}><Icon name={icon} size={36} /></View>
    <Text accessibilityRole="header" style={[typography.section, styles.centre]}>{text}</Text>
    {onFind && <Button title={t.find} onPress={onFind} />}
  </View>;
}
export const LoadingState = ({text}: {text: string}) => <View style={styles.state}><InlineStatus kind="loading" label={text} message={text} /></View>;
/** An error or sync problem with its retry. */
export function Problem({message, busy = false, onRetry}: {message: string; busy?: boolean; onRetry: () => void}) {
  return <View style={styles.state} testID="my-routes-problem">
    <InlineStatus kind="error" message={message} />
    <Button title={t.retry} variant="secondary" icon="refresh" busy={busy} onPress={onRetry} />
  </View>;
}
const styles = StyleSheet.create({
  thumb: {width: THUMB, height: THUMB, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center'},
  photo: {width: THUMB, height: THUMB},
  chip: {alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: colors.mint, marginTop: 2},
  chipText: {fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.forest},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, divided: {borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.divider},
  main: {flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md},
  text: {flex: 1, minWidth: 0, gap: 2}, figures: {fontSize: 14, lineHeight: 20, color: colors.text, fontVariant: ['tabular-nums']},
  warning: {fontSize: 13, lineHeight: 18, color: colors.amber},
  action: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'}, pressed: {opacity: 0.6},
  empty: {alignItems: 'center', gap: spacing.lg, paddingTop: 88, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg}, centre: {textAlign: 'center'},
  emptyIcon: {width: 88, height: 88, borderRadius: 44, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center'},
  state: {backgroundColor: colors.surface, borderRadius: 18, padding: spacing.sm, gap: spacing.sm},
});
