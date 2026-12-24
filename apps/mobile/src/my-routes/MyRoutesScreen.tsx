import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ForestHeader, Icon } from '../components/ui';
import { MY_ROUTES_TABS, type MyRoutesTab } from '../navigation';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { CompletedTab } from './CompletedTab';
import { FavoritesTab } from './FavoritesTab';
import { PlansTab, type PlansTabProps } from './PlansTab';

/** UI1 "Moje poti": Načrti, Opravljeni and Shranjene (docs/product/UI1_MOJE_POTI.md). */
export function MyRoutesScreen({active, tab, onTab, onNewRoute, onOpenRoute, onOpenCatalogue, ...plans}: PlansTabProps & {
  active: boolean; tab: MyRoutesTab; onTab: (tab: MyRoutesTab) => void; onNewRoute: () => void;
  onOpenRoute: (id: string) => void; onOpenCatalogue: (id: string) => void;
}) {
  const insets = useSafeAreaInsets();
  // Keyed by tab, so a tab always opens at its top.
  return <ScrollView key={tab} testID="my-routes" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
    <View style={styles.overscroll} />
    <ForestHeader style={[styles.header, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)}]}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={styles.title}>{t.title}</Text>
        {tab === 'plans' && <Pressable accessibilityRole="button" accessibilityLabel={t.newRoute} onPress={onNewRoute} style={({pressed}) => [styles.newRoute, pressed && styles.pressed]}>
          <Icon name="plus" size={20} color={colors.onForest} /><Text style={styles.newRouteText}>{t.newRoute}</Text>
        </Pressable>}
      </View>
      <View accessibilityRole="tablist" style={styles.tabs}>{MY_ROUTES_TABS.map(item => {
        const selected = item === tab;
        return <Pressable key={item} accessibilityRole="tab" accessibilityLabel={t.tabs[item]} accessibilityState={{selected}} onPress={() => onTab(item)} style={[styles.tab, selected && styles.tabSelected]}>
          <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{t.tabs[item]}</Text></Pressable>;
      })}</View>
    </ForestHeader>
    <View style={[styles.body, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)}]}>
      {tab === 'plans' ? <PlansTab {...plans} /> : tab === 'completed' ? <CompletedTab active={active} />
        : <FavoritesTab onOpenRoute={onOpenRoute} onOpenCatalogue={onOpenCatalogue} onFind={plans.onFind} />}
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  scroll: {flexGrow: 1, backgroundColor: colors.canvas, paddingBottom: spacing.xxl},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingTop: spacing.md, paddingBottom: 52, gap: spacing.md},
  titleRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48},
  title: {...typography.display, color: colors.onForest, flexShrink: 1},
  newRoute: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: 24, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  newRouteText: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.onForest, flexShrink: 1},
  tabs: {flexDirection: 'row', flexWrap: 'wrap', padding: 4, borderRadius: 18, backgroundColor: colors.forestDeep},
  tab: {flexGrow: 1, flexBasis: 90, minHeight: 48, paddingHorizontal: spacing.xs, borderRadius: 14, alignItems: 'center', justifyContent: 'center'},
  tabSelected: {backgroundColor: colors.surface}, tabText: {fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.onForestMuted, textAlign: 'center'},
  tabTextSelected: {color: colors.forest, fontWeight: '700'}, pressed: {opacity: 0.7},
  body: {marginTop: -36, gap: spacing.lg},
});
