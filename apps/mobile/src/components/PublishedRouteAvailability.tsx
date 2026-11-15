import { StyleSheet, Text, View } from 'react-native';
import type { PublishedRouteDetails } from '../route-details';
import { colors, spacing, typography } from '../theme';
import { Disclosure } from './ui';

// Keep the two published-data slots together until sourced geometry/waypoints exist.
export function PublishedRouteAvailability({details}: {details: PublishedRouteDetails}) {
  return <View testID={`published-geometry-${details.geometry.status}`}>
    <Disclosure title="Zemljevid in točke" icon="map-outline" summary="Preverjena trasa in točke še niso na voljo.">
      <Text testID={`published-waypoints-${details.waypoints.status}`} style={typography.caption}>
        Vmesnih točk in časov ne ocenjujemo. Potek je opisan v izvirnem viru.
      </Text>
      <Text style={styles.note}>Izračun v načrtovalniku poveže izbrani točki; ne nadomesti preverjene objavljene trase.</Text>
    </Disclosure>
  </View>;
}
const styles = StyleSheet.create({note: {...typography.caption, color: colors.muted, marginTop: spacing.xs}});
