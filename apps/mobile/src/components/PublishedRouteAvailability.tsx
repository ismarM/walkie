import { StyleSheet, Text, View } from 'react-native';
import type { VerifiedTrail } from '@walkie/shared';
import type { PublishedRouteDetails } from '../route-details';
import { colors, spacing, typography } from '../theme';
import { TrailVerificationDetails } from './VerifiedTrail';
import { Disclosure } from './ui';

// Published-data slots. A bundled verified trail (F6) fills the geometry slot; waypoints and
// times along the way are still not estimated.
export function PublishedRouteAvailability({details, trail = null}: {details: PublishedRouteDetails; trail?: VerifiedTrail | null}) {
  return <View testID={`published-geometry-${trail ? 'verified' : details.geometry.status}`}>
    <Disclosure title="Zemljevid in točke" icon="map-outline"
      summary={trail ? 'Preverjena trasa · OpenStreetMap' : 'Preverjena trasa in točke še niso na voljo.'}>
      {trail && <TrailVerificationDetails trail={trail} />}
      <Text testID={`published-waypoints-${details.waypoints.status}`} style={typography.caption}>
        Vmesnih točk in časov ne ocenjujemo. Potek je opisan v izvirnem viru.
      </Text>
      <Text style={styles.note}>Izračun v načrtovalniku poveže izbrani točki; ne nadomesti preverjene objavljene trase.</Text>
    </Disclosure>
  </View>;
}
const styles = StyleSheet.create({note: {...typography.caption, color: colors.muted, marginTop: spacing.xs}});
