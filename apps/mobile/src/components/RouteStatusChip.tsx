import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UNREVIEWED_EXPLANATION, UNREVIEWED_LABEL, VERIFIED_EXPLANATION, VERIFIED_LABEL } from '../catalogue/catalogue-format';
import { colors, radii, typography } from '../theme';
import { Icon } from './ui';

/** UI5 §3.1: every catalogue route is "Nepregledano"; only a photo route with a verified trail is "Preverjena trasa". */
export type LineStatus = 'verified' | 'unreviewed';
export const STATUS_TEXT: Record<LineStatus, {label: string; explanation: string}> = {
  verified: {label: VERIFIED_LABEL, explanation: VERIFIED_EXPLANATION},
  unreviewed: {label: UNREVIEWED_LABEL, explanation: UNREVIEWED_EXPLANATION},
};
type Props = {status: LineStatus; testID?: string};
export function RouteStatusChip({status, testID}: Props) {
  const {label, explanation} = STATUS_TEXT[status];
  return <View testID={testID} accessible accessibilityLabel={`${label}. ${explanation}`} style={[styles.chip, status === 'verified' && styles.verified]}><ChipContent status={status} /></View>;
}
/** The same label as a button: a tap shows or hides what it means. */
export function RouteStatusButton({status, testID}: Props) {
  const [open, setOpen] = useState(false), {label, explanation} = STATUS_TEXT[status];
  return <View style={styles.block}>
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Pove, kaj oznaka pomeni." accessibilityState={{expanded: open}} onPress={() => setOpen(value => !value)} style={styles.target}>
      <View style={[styles.chip, status === 'verified' && styles.verified]}><ChipContent status={status} /><Icon name={open ? 'chevron-up' : 'information-outline'} size={15} color={colors.forest} /></View>
    </Pressable>
    {open && <Text accessibilityLiveRegion="polite" style={typography.caption}>{explanation}</Text>}
  </View>;
}
function ChipContent({status}: {status: LineStatus}) {
  return <><Icon name={status === 'verified' ? 'shield-check' : 'account-search-outline'} size={15} color={colors.forest} /><Text style={styles.text}>{STATUS_TEXT[status].label}</Text></>;
}
const styles = StyleSheet.create({
  block: {gap: 2}, target: {minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start'},
  chip: {flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  verified: {backgroundColor: colors.mint, borderColor: colors.mint},
  text: {fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
});
