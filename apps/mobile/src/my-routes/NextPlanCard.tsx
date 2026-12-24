import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, Icon, IconChip } from '../components/ui';
import { usePlansStore } from '../saved/PlansStoreProvider';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { planDateLabel } from './format';
import { useOpenPlan, useStoredPlans, type OpenPlanProps } from './stored-plans';

/** UI4 §4: the next plan on Home, the same one as in "Moje poti". Without one there is no card. */
export function NextPlanCard(props: OpenPlanProps) {
  const {next} = useStoredPlans(usePlansStore().records), open = useOpenPlan(props);
  if (!next) return null;
  const date = planDateLabel(next);
  return <Card style={styles.card}><Pressable testID="home-next-plan" accessibilityRole="button" accessibilityLabel={`${t.nextHike}: ${next.plan.name}`} accessibilityValue={{text: date}}
    onPress={() => open(next)} style={({pressed}) => [styles.press, pressed && {opacity: 0.7}]}>
    <IconChip name="calendar-check-outline" size={48} />
    <View style={styles.text}><Text style={typography.heading}>{next.plan.name}</Text><Text style={typography.caption}>{date}</Text></View>
    <Icon name="chevron-right" size={24} color={colors.muted} />
  </Pressable></Card>;
}
const styles = StyleSheet.create({card: {padding: 0}, press: {minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md}, text: {flex: 1, gap: 2}});
