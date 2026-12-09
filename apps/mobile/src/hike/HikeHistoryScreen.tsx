import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, type FinishedHike } from '@walkie/shared';
import { Button, Card, ForestHeader, InlineStatus } from '../components/ui';
import { colors, spacing, typography } from '../theme';
import { useHike } from './HikeProvider';
import { SummaryRows } from './HikeScreen';
import { clockOf, dateOf, hikeStrings as t } from './hike-strings';

// F7-3 D8: finished hikes stay on this phone for the F9 history, deletable one by one or all at once. Nothing is uploaded.
export function HikeHistoryScreen({active, onBack}: {active: boolean; onBack: () => void}) {
  const {store, uid, snapshot} = useHike();
  const insets = useSafeAreaInsets();
  const [hikes, setHikes] = useState<FinishedHike[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => { store.listFinished(uid).then(list => { setHikes(list); setError(false); }, () => setError(true)); }, [store, uid]);
  useEffect(() => { if (active) load(); }, [active, load, snapshot.phase]);
  function remove(hike: FinishedHike) {
    Alert.alert(t.deleteTrackTitle, t.deleteTrackBody, [{text: t.cancel, style: 'cancel'}, {text: t.delete, style: 'destructive', onPress: () => { void store.deleteFinished(uid, hike.id).then(load, () => setError(true)); }}]);
  }
  function removeAll() {
    Alert.alert(t.deleteAllTitle, t.deleteAllBody, [{text: t.cancel, style: 'cancel'}, {text: t.delete, style: 'destructive', onPress: () => { void store.deleteAllFinished(uid).then(load, () => setError(true)); }}]);
  }
  return <ScrollView style={{flex: 1, backgroundColor: colors.canvas}} contentContainerStyle={{paddingBottom: insets.bottom + spacing.xxl}} testID="hike-history">
    <ForestHeader style={styles.header}><Text style={styles.title} accessibilityRole="header">{t.historyTitle}</Text><Text style={styles.sub}>{t.historyNote}</Text></ForestHeader>
    <View style={styles.body}>
      {error && <InlineStatus kind="error" message={t.unreadable} />}
      {hikes !== null && hikes.length === 0 && <Text style={typography.body}>{t.historyEmpty}</Text>}
      {hikes?.map(hike => <Card key={hike.id}><View testID={`hike-record-${hike.id}`} style={{gap: spacing.sm}}>
        <Text accessibilityRole="header" style={typography.heading}>{hike.plan.name}</Text>
        <Text style={typography.caption}>{dateOf(hike.summary.startedAt)} · {clockOf(hike.summary.startedAt)}–{clockOf(hike.summary.finishedAt)} · {formatHikingDistance(hike.summary.routeWalkedMeters ?? hike.summary.trackMeters)}</Text>
        <Button title={open === hike.id ? t.close : t.summaryTitle} variant="secondary" onPress={() => setOpen(open === hike.id ? null : hike.id)} />
        {open === hike.id && <SummaryRows hike={hike} />}
        <Button title={`${t.delete}: ${hike.plan.name}`} variant="ghost" icon="trash-can-outline" onPress={() => remove(hike)} />
      </View></Card>)}
      {hikes !== null && hikes.length > 1 && <Button title={t.deleteAll} variant="secondary" icon="trash-can-outline" onPress={removeAll} />}
      <Button title={t.back} variant="ghost" onPress={onBack} />
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  header: {padding: spacing.lg, gap: spacing.sm}, title: {fontSize: 26, lineHeight: 31, fontWeight: '800', color: colors.onForest}, sub: {...typography.body, color: colors.onForestMuted},
  body: {padding: spacing.lg, gap: spacing.md},
});
