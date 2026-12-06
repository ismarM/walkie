import { routePhoto } from '../route-photos';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber } from '@walkie/shared';
import { missingRouteFacts, type HomeRoute } from '../home-routes';
import { homeStrings } from '../strings';
import { colors, elevation } from '../theme';
import { DifficultyBadge } from './DifficultyBadge';
import { Icon, type IconName } from './ui';

const duration = (seconds: number) => formatHikingDuration(seconds).replace(' 0 min', '');

function metrics(route: HomeRoute): {icon: IconName; value: string; label: string}[] {
  const values: {icon: IconName; value: string; label: string}[] = [
    {icon: 'clock-outline', value: route.durationUpperSeconds
      ? `${route.durationSeconds / 60}–${route.durationUpperSeconds / 60} min` : `≈ ${duration(route.durationSeconds)}`, label: 'Enosmerna hoja po viru'},
    {icon: 'arrow-left-right', value: route.distanceMeters === undefined ? '—' : formatHikingDistance(route.distanceMeters), label: 'Dolžina po viru'},
    {icon: 'terrain', value: route.ascentMeters === undefined ? '—' : `↑ ${formatSlovenianNumber(route.ascentMeters)} m`, label: 'Vzpon po viru'},
  ];
  return values.filter(stat => stat.value !== '—');
}
function RouteMetrics({route, featured}: {route: HomeRoute; featured: boolean}) {
  return <View style={[styles.metrics, featured && styles.heroMetrics]}>
    {metrics(route).map((stat, index) => <View key={stat.label} accessible
      accessibilityLabel={`${stat.label}: ${stat.value}`}
      style={[styles.metric, index > 0 && styles.divider]}>
      <Icon name={stat.icon} size={featured ? 15 : 13} color={colors.primary} />
      <Text style={[styles.metricText, featured && styles.heroMetricText]}>{stat.value}</Text>
    </View>)}
    {featured && <DifficultyBadge difficulty={route.difficulty} inline />}
  </View>;
}

export function HomeRouteCard({route, variant = 'standard', onSelect, favorite, favoritesBusy, onToggleFavorite, reason}: {
  route: HomeRoute; variant?: 'featured' | 'standard' | 'regional'; onSelect: (route: HomeRoute) => void;
  favorite: boolean; favoritesBusy: boolean; onToggleFavorite: (id: string) => void;
  /** F5P: why this route is suggested (from sourced data only). */
  reason?: string;
}) {
  const [failed, setFailed] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  const featured = variant === 'featured';
  const horizontal = variant === 'regional' && width >= 360 && fontScale <= 1.3;
  const fullWidth = variant !== 'standard' || width < 360 || fontScale > 1.3;
  const photo = routePhoto(route.id);
  const image = <View testID={`home-photo-panel-${route.id}`}
    style={[styles.photoPanel, featured ? styles.heroImage : horizontal ? styles.regionalImage : styles.standardImage]}>
    {!failed && photo ? <Image testID={`home-photo-${route.id}`} source={photo} resizeMode="cover" accessible={false}
      pointerEvents="none" style={styles.imageBounds} onError={() => setFailed(true)} />
      : <View style={[styles.fallback, featured && styles.heroFallback]}>
        <Icon name="terrain" size={32} color={featured ? colors.onForest : colors.primary} />
        <Text style={[styles.fallbackText, featured && styles.heroFallbackText]}>{homeStrings.photoUnavailable}</Text>
      </View>}
  </View>;
  return <View testID={`home-card-${route.id}`} style={[styles.shadow, elevation.card, fullWidth && styles.fullWidth, featured && styles.heroShadow]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Podrobnosti: ${route.name}`}
      accessibilityHint={`${route.itinerary}. Odpre podatke objavljene poti brez spreminjanja načrta.`}
      accessibilityValue={{text: `Podatki objavljene poti. ${metrics(route).map(stat => `${stat.label}: ${stat.value}`).join('. ')}. ${missingRouteFacts(route) ?? ''} ${route.tag}.${route.summitMeters === undefined ? '' : ` Vrh ${route.summitMeters} metrov nad morjem.`}${reason ? ` Predlagano: ${reason}.` : ''}`}}
      onPress={() => onSelect(route)}
      style={({pressed}) => [styles.card, horizontal && styles.horizontal, featured && styles.hero, pressed && styles.pressed]}>
      {image}
      {featured ? <>
        <Image testID="home-hero-shade" source={require('../../assets/hero-shade.png')} resizeMode="stretch"
          accessible={false} pointerEvents="none" style={styles.imageBounds} />
        <View style={styles.heroContent}>
          <View style={styles.featureBadge}><Icon name={reason ? 'star-four-points-outline' : 'star-outline'} size={16} color={colors.onForest} />
            <Text style={styles.featureBadgeText}>{reason ?? homeStrings.featured}</Text></View>
          <View style={styles.heroSpace} />
          <View style={styles.heroHeading}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroTitle}>{route.name}</Text>
              <Text style={styles.heroDescription}>{route.description}</Text>
            </View>
            <View testID="home-hero-arrow" style={styles.arrow}><Icon name="chevron-right" size={26} color={colors.forest} /></View>
          </View>
          <RouteMetrics route={route} featured />
        </View>
      </> : <View testID={`home-info-${route.id}`} style={[styles.content, horizontal && styles.regionalContent]}>
        <Text style={styles.title}>{route.name}</Text>
        <View style={styles.location}><Icon name="map-marker-outline" size={14} color={colors.muted} />
          <Text style={styles.region}>{route.region}</Text></View>
        <RouteMetrics route={route} featured={false} />
        <DifficultyBadge difficulty={route.difficulty} />
        {reason && <View testID={`home-reason-${route.id}`} style={styles.reason}><Icon name="star-four-points-outline" size={13} color={colors.leaf} />
          <Text style={styles.reasonText}>{reason}</Text></View>}
      </View>}
    </Pressable>
    {/* A sibling of the route action: saving never activates navigation. */}
    <Pressable accessibilityRole="button" accessibilityLabel={`${favorite ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
      accessibilityState={{selected: favorite, disabled: favoritesBusy, busy: favoritesBusy}}
      disabled={favoritesBusy} onPress={event => {event?.stopPropagation(); onToggleFavorite(route.id);}}
      style={({pressed}) => [styles.heartTarget, horizontal ? styles.heartOnRegionalPhoto : styles.heartOnRight, pressed && styles.pressed]}>
      <View style={styles.heartCircle}>{favoritesBusy ? <ActivityIndicator size="small" color={colors.primary} />
        : <Icon name={favorite ? 'heart' : 'heart-outline'} size={24} color={colors.forest} />}</View>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  shadow: {flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0, borderRadius: 19, backgroundColor: colors.surface},
  fullWidth: {flexBasis: 'auto', flexGrow: 0},
  card: {minHeight: 48, minWidth: 48, borderRadius: 19, overflow: 'hidden', backgroundColor: colors.surface},
  pressed: {opacity: 0.85},
  reason: {flexDirection: 'row', alignItems: 'center', gap: 4},
  reasonText: {fontSize: 11, lineHeight: 16, fontWeight: '700', color: colors.leaf, flexShrink: 1},
  // Both dimensions override Image's bundled intrinsic size on iOS and Android.
  imageBounds: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  photoPanel: {overflow: 'hidden', backgroundColor: colors.soft},
  standardImage: {width: '100%', aspectRatio: 1.95},
  horizontal: {flexDirection: 'row'},
  regionalImage: {width: '43%', alignSelf: 'stretch', minHeight: 112},
  content: {padding: 10, gap: 6, backgroundColor: colors.surface}, regionalContent: {flex: 1, padding: 12},
  title: {fontSize: 16, lineHeight: 20, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  location: {flexDirection: 'row', gap: 3, alignItems: 'center'},
  region: {fontSize: 11, lineHeight: 16, color: colors.muted, flexShrink: 1},
  metrics: {flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 1, alignItems: 'center'},
  metric: {flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1},
  divider: {borderLeftWidth: StyleSheet.hairlineWidth, borderColor: '#bcc9be', paddingLeft: 5},
  metricText: {fontSize: 11, lineHeight: 17, color: colors.text, flexShrink: 1, fontVariant: ['tabular-nums']},
  heroShadow: {borderRadius: 23},
  hero: {borderRadius: 23, borderWidth: 1, borderColor: colors.surface, backgroundColor: colors.forest},
  heroImage: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  heroContent: {padding: 9, paddingTop: 14, gap: 9, minHeight: 216},
  featureBadge: {flexDirection: 'row', gap: 6, alignSelf: 'flex-start', alignItems: 'center', marginLeft: 7, marginRight: 48,
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, backgroundColor: colors.primary},
  featureBadgeText: {fontSize: 13, lineHeight: 17, fontWeight: '600', color: colors.onForest, flexShrink: 1},
  heroSpace: {minHeight: 25, flexGrow: 1},
  heroHeading: {flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 5},
  heroCopy: {flex: 1, gap: 4},
  heroTitle: {fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7, color: colors.onForest,
    textShadowColor: 'rgba(0,0,0,0.3)', textShadowOffset: {width: 0, height: 1}, textShadowRadius: 3},
  heroDescription: {fontSize: 12, lineHeight: 17, color: colors.onForest},
  arrow: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, marginBottom: 2},
  heroMetrics: {backgroundColor: 'rgba(255,255,250,0.97)', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 9,
    justifyContent: 'space-between', gap: 6},
  heroMetricText: {fontSize: 11, lineHeight: 18, fontWeight: '700'},
  heartTarget: {position: 'absolute', top: 2, minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', zIndex: 2},
  heartOnRight: {right: 2}, heartOnRegionalPhoto: {left: '43%', marginLeft: -50},
  heartCircle: {width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center'},
  fallback: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8, gap: 4},
  heroFallback: {backgroundColor: colors.forest},
  fallbackText: {fontSize: 12, lineHeight: 17, color: colors.primary, textAlign: 'center'},
  heroFallbackText: {color: colors.onForest},
});
