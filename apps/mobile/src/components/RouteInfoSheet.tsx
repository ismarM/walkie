import { useState, type ReactNode } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type { RouteSheet } from '../route-info';
import { detailsStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { Sheet } from './Sheet';
import { Button, Icon, InlineStatus } from './ui';

/** UI5 §3.2: everything about a route that is not needed at first sight. Nothing here is stated without its source. */
export function RouteInfoSheet({sheet, onClose}: {sheet: RouteSheet; onClose: () => void}) {
  const [error, setError] = useState<string | null>(null);
  async function open(url: string) { setError(null); try { await Linking.openURL(url); } catch { setError(t.linkFailed); } }
  async function share() { setError(null); try { await Share.share({message: sheet.share}); } catch { setError(t.shareFailed); } }
  return <Sheet testID="route-sheet" title={t.sheet} closeLabel={t.closeSheet} onClose={onClose}
    footer={<>{error && <InlineStatus kind="error" message={error} />}<Button title={t.share} icon="share-variant-outline" variant="secondary" onPress={() => { void share(); }} /></>}>
    <Section title={t.description}><Text style={typography.body}>{sheet.description}</Text>{sheet.facts.map(fact => <Text key={fact} style={typography.caption}>{fact}</Text>)}</Section>
    {sheet.points.length > 0 && <Section title={t.points}>{sheet.points.map(point => <View key={point.id} accessible accessibilityLabel={`${point.label}: ${point.along}`} style={styles.row}>
      <Text style={styles.grow}>{point.label}</Text><Text style={typography.caption}>{point.along}</Text></View>)}</Section>}
    {sheet.published && <Section title={t.published} testID="sheet-published">{sheet.published.map(line => <Text key={line} style={typography.body}>{line}</Text>)}</Section>}
    <Section title={t.difficulty}>{sheet.difficulty.map(line => <Text key={line} style={typography.caption}>{line}</Text>)}</Section>
    <Section title={t.checks} testID="sheet-checks">
      {sheet.checksIntro.map(line => <Text key={line} style={typography.caption}>{line}</Text>)}
      {sheet.checks.map(check => <View key={check.id} accessible accessibilityLabel={t.checkSpoken(check.label, check.passed)} style={styles.row}>
        <Icon name={check.passed ? 'check-circle' : 'minus-circle-outline'} size={16} color={check.passed ? colors.leaf : colors.amber} /><Text style={styles.grow}>{check.label}</Text></View>)}
    </Section>
    <Section title={t.sources}>
      {sheet.credits.map(line => <Text key={line} style={typography.caption}>{line}</Text>)}
      {sheet.links.map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label} onPress={() => { void open(link.url); }} style={styles.link}>
        <Text style={styles.linkText}>{link.label}</Text><Icon name="open-in-new" size={16} /></Pressable>)}
    </Section>
  </Sheet>;
}
function Section({title, testID, children}: {title: string; testID?: string; children: ReactNode}) {
  return <View testID={testID} style={styles.section}><Text accessibilityRole="header" style={typography.heading}>{title}</Text>{children}</View>;
}
const styles = StyleSheet.create({
  section: {gap: spacing.sm}, row: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, grow: {...typography.body, flex: 1},
  link: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm}, linkText: {...typography.body, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
});
