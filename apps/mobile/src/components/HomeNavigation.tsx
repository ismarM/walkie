import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { homeStrings, myRoutesStrings } from '../strings';
import { colors } from '../theme';
import { Icon } from './ui';
import type { ScreenName } from '../navigation';

export function HomeNavigation({screen, onNavigate}: {
  screen: ScreenName; onNavigate: (screen: 'home' | 'savedPlans' | 'profile') => void;
}) {
  const insets = useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={[styles.bar, {paddingBottom: Math.max(8, insets.bottom),
    paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right)}]}>
    {(['home', 'savedPlans', 'profile'] as const).map(destination => {
      const selected = destination === 'home' ? (screen === 'home' || screen === 'catalogue' || screen === 'discover' || screen === 'routeDetails') : destination === 'profile' ? screen === 'profile' : (screen === 'savedPlans' || screen === 'planner' || screen === 'createRoute' || screen === 'trailPlan' || screen === 'preparation');
      return <Pressable key={destination} accessibilityRole="tab" accessibilityState={{selected}}
        accessibilityLabel={destination === 'profile' ? 'Profil' : destination === 'home' ? homeStrings.home : myRoutesStrings.navigation}
        onPress={() => onNavigate(destination)} style={({pressed}) => [styles.tab, pressed && styles.pressed]}>
        <View style={[styles.icon, selected && styles.selected]}><Icon name={destination === 'home' ? (selected ? 'home' : 'home-outline') : destination === 'profile' ? 'account-outline' : 'map-marker-path'}
          size={27} color={selected ? colors.primary : colors.muted} /></View>
        <Text style={[styles.label, selected && styles.selectedLabel]}>{destination === 'profile' ? 'Profil' : destination === 'home' ? homeStrings.home : myRoutesStrings.navigation}</Text>
      </Pressable>;
    })}
  </View>;
}
const styles = StyleSheet.create({
  bar: {flexDirection: 'row', backgroundColor: colors.surface, paddingTop: 5, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.divider, shadowColor: colors.forest,
    shadowOffset: {width: 0, height: -3}, shadowOpacity: 0.05, shadowRadius: 12, elevation: 6},
  tab: {flex: 1, minWidth: 48, minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, gap: 1},
  icon: {paddingHorizontal: 21, paddingVertical: 4, borderRadius: 24}, selected: {backgroundColor: colors.soft},
  label: {fontSize: 12, lineHeight: 17, fontWeight: '500', color: colors.muted, textAlign: 'center'},
  selectedLabel: {color: colors.primary, fontWeight: '700'}, pressed: {opacity: 0.7},
});
