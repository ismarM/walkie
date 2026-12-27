import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import { Icon, InlineStatus } from '../components/ui';
import { profileStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { PRIVACY, SOURCES } from './about';

/** "Zasebnost", before and after sign-in (UI7 §5). */
export function PrivacySheet({onClose}: {onClose: () => void}) {
  return <Sheet testID="privacy-sheet" title={t.privacy} closeLabel={t.close} onClose={onClose}>
    {PRIVACY.map(({title, lines}) => <View key={title} style={styles.section}>
      <Text accessibilityRole="header" style={typography.heading}>{title}</Text>
      {lines.map(line => <Text key={line} style={typography.body}>{line}</Text>)}
    </View>)}
  </Sheet>;
}
export function SourcesSheet({onClose}: {onClose: () => void}) {
  const [failed, setFailed] = useState(false);
  async function open(url: string) { setFailed(false); try { await Linking.openURL(url); } catch { setFailed(true); } }
  return <Sheet testID="sources-sheet" title={t.sources} closeLabel={t.close} onClose={onClose} footer={failed && <InlineStatus kind="error" message={t.linkFailed} />}>
    {SOURCES.map(({title, items}) => <View key={title} style={styles.section}>
      <Text accessibilityRole="header" style={typography.heading}>{title}</Text>
      {items.map(({text, links}) => <View key={text}>
        <Text style={typography.body}>{text}</Text>
        <View style={styles.links}>{links.map(({label, url}) => <Pressable key={url} accessibilityRole="link" accessibilityLabel={`${label}: ${text}`} onPress={() => void open(url)} style={styles.link}>
          <Text style={styles.linkText}>{label}</Text><Icon name="open-in-new" size={16} /></Pressable>)}</View>
      </View>)}
    </View>)}
  </Sheet>;
}
const styles = StyleSheet.create({
  section: {gap: spacing.sm}, links: {flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg},
  link: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, linkText: {...typography.body, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
});
