import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PlanPreparation, SelectedRouteSnapshot } from '@walkie/shared';
import { Button, Icon, InlineStatus } from '../components/ui';
import { exportStrings as t } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { previewComponent, sharePdf } from './export-native';
import { buildExportPlan, exportFileName, type ExportSections, type ExportSource } from './export-plan';
import { exportHtml } from './pages';
import { useExportMaps } from './use-export-maps';

/** "Izvozi načrt" (UI3 §5): the preview shows exactly the document that becomes the PDF. */
export function ExportScreen({name, route, prepared, source, names, onClose}: {
  name: string; route: SelectedRouteSnapshot; prepared: PlanPreparation; source: ExportSource; names: readonly (string | null)[]; onClose: () => void;
}) {
  const insets = useSafeAreaInsets(), {height} = useWindowDimensions();
  // The plan cannot change while this screen covers it, so it is read once.
  const [plan] = useState(() => buildExportPlan({name, route, prepared, source, names, today: new Date()}));
  const [sections, setSections] = useState<ExportSections>({profile: true, timeline: true, gear: true});
  const [share, setShare] = useState<{busy: boolean; error: string | null}>({busy: false, error: null});
  const {maps, problem, retry} = useExportMaps(plan);
  const html = useMemo(() => plan && maps && exportHtml(plan, sections, maps), [plan, sections, maps]);
  const Preview = previewComponent();
  const switches = (['profile', 'timeline', 'gear'] as const).filter(key => key !== 'profile' || plan?.profile).filter(key => key !== 'gear' || plan?.gear.length);

  async function send() {
    if (!html || !plan) return;
    setShare({busy: true, error: null});
    try { setShare({busy: false, error: await sharePdf(html, exportFileName(plan.name)) ? null : t.noSharing}); }
    catch { setShare({busy: false, error: t.failed}); }
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View testID="export-screen" accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.root, {paddingTop: insets.top}]}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={onClose} style={({pressed}) => [styles.close, elevation.card, pressed && {opacity: 0.7}]}><Icon name="close" size={24} /></Pressable>
        <Text accessibilityRole="header" style={styles.title}>{t.title}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.preview, {height: Math.max(280, height * 0.5)}]}>
          {html ? <Preview testID="export-preview" accessibilityLabel={t.preview} source={{html}} originWhitelist={['about:*']} javaScriptEnabled={false} setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={({url}) => url.startsWith('about:')} scalesPageToFit={false} setBuiltInZoomControls setDisplayZoomControls={false} nestedScrollEnabled style={styles.web} />
            : <View style={styles.loading}><InlineStatus kind={plan ? 'loading' : 'error'} message={plan ? t.loading : t.failed} /></View>}
        </View>
        {problem && <View testID="export-problem" style={styles.problem}>
          <Text accessibilityRole="alert" style={styles.problemText}>{problem === 'relief' ? t.reliefFailed : problem === 'roads' ? t.roadsFailed : t.nothingLoaded}</Text>
          <Button title={t.retry} icon="refresh" variant="secondary" onPress={retry} />
        </View>}
        <View style={[styles.card, elevation.card]}>
          {switches.map((key, i) => <View key={key} style={[styles.row, i > 0 && styles.divided]}>
            <Text accessible={false} importantForAccessibility="no" style={styles.rowText}>{t.switches[key]}</Text>
            <Switch accessibilityLabel={t.switches[key]} value={sections[key]} onValueChange={on => setSections(current => ({...current, [key]: on}))} trackColor={{true: colors.route}} />
          </View>)}
        </View>
      </ScrollView>
      <View style={[styles.bar, {paddingBottom: insets.bottom + spacing.md}]}>
        {share.error && <InlineStatus kind="error" message={share.error} />}
        <Button title={t.share} icon="export-variant" busy={share.busy} disabled={!html} onPress={() => { void send(); }} />
      </View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  head: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md},
  close: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface}, title: {...typography.section, flex: 1},
  content: {paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg},
  preview: {borderRadius: radii.control, overflow: 'hidden', backgroundColor: '#dfe6dc'}, web: {flex: 1, backgroundColor: 'transparent'}, loading: {flex: 1, justifyContent: 'center', padding: spacing.lg},
  problem: {gap: spacing.sm, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine}, problemText: {...typography.body, fontWeight: '700', color: colors.amber},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: spacing.lg}, row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm},
  divided: {borderTopWidth: 1, borderTopColor: colors.divider}, rowText: {...typography.body, fontWeight: '600', flex: 1},
  bar: {paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, backgroundColor: colors.surface},
});
