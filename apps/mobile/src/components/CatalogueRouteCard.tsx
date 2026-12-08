import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { RouteSummary } from '@walkie/shared';
import { areaName, difficultyOf, measuredFigures, routeTitleLine, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { colors, elevation } from '../theme';
import { DifficultyBadge } from './DifficultyBadge';
import { Icon } from './ui';
import { RouteTrace } from './RouteTrace';

// F6C C3: a catalogue route without a photograph (spec §10.5): a calm terrain card in the F5P card language.
// Only measured figures; the walking time is deliberately absent while it is provisional.
export function CatalogueRouteCard({route, onSelect, favorite, favoritesBusy, onToggleFavorite, reason}: {
  route: RouteSummary; onSelect: (id: string) => void; favorite: boolean; favoritesBusy: boolean; onToggleFavorite: (id: string) => void;
  /** F5P: why this route is suggested (sourced data only). */
  reason?: string | undefined;
}) {
  const figures = measuredFigures(route).filter(figure => figure.key !== 'descent' && figure.key !== 'highest');
  return <View testID={`catalogue-card-${route.id}`} style={[styles.shadow, elevation.card]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Podrobnosti: ${route.name}`}
      accessibilityHint={`${routeTitleLine(route)}. ${UNREVIEWED_LABEL}. Odpre podrobnosti poti iz kataloga.`}
      accessibilityValue={{text: figures.map(figure => `${figure.label}: ${figure.value}`).join('. ')}}
      onPress={() => onSelect(route.id)} style={({pressed}) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.band}>
        <RouteTrace overview={route.overview} width={150} height={48} />
        <View style={styles.chip}><Text style={styles.chipText}>{UNREVIEWED_LABEL}</Text></View>
      </View>
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={2}>{route.name}</Text>
        <View style={styles.location}><Icon name="map-marker-outline" size={14} color={colors.muted} />
          <Text style={styles.region} numberOfLines={1}>{routeTitleLine(route)}</Text></View>
        <View style={styles.metrics}>
          {figures.map((figure, index) => <View key={figure.key} accessible accessibilityLabel={`${figure.label}: ${figure.value}`} style={[styles.metric, index > 0 && styles.divider]}>
            <Text style={styles.metricText}>{figure.value}</Text></View>)}
        </View>
        <DifficultyBadge difficulty={difficultyOf(route)} />
        {reason && <View testID={`catalogue-reason-${route.id}`} style={styles.reason}><Icon name="star-four-points-outline" size={13} color={colors.leaf} />
          <Text style={styles.reasonText}>{reason}</Text></View>}
        {!reason && route.area && <Text style={styles.areaText}>{areaName(route)}</Text>}
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`${favorite ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
      accessibilityState={{selected: favorite, disabled: favoritesBusy, busy: favoritesBusy}} disabled={favoritesBusy}
      onPress={event => {event?.stopPropagation(); onToggleFavorite(route.id);}} style={({pressed}) => [styles.heartTarget, pressed && styles.pressed]}>
      <View style={styles.heartCircle}>{favoritesBusy ? <ActivityIndicator size="small" color={colors.primary} />
        : <Icon name={favorite ? 'heart' : 'heart-outline'} size={24} color={colors.forest} />}</View>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  shadow: {flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0, borderRadius: 19, backgroundColor: colors.surface},
  card: {minHeight: 48, borderRadius: 19, overflow: 'hidden', backgroundColor: colors.surface},
  pressed: {opacity: 0.85},
  band: {height: 56, backgroundColor: colors.mint, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12},
  chip: {paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.8)', marginRight: 40},
  chipText: {fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
  content: {padding: 10, gap: 6},
  title: {fontSize: 16, lineHeight: 20, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  location: {flexDirection: 'row', gap: 3, alignItems: 'center'},
  region: {fontSize: 11, lineHeight: 16, color: colors.muted, flexShrink: 1},
  metrics: {flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center'},
  metric: {flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1},
  divider: {borderLeftWidth: StyleSheet.hairlineWidth, borderColor: '#bcc9be', paddingLeft: 5},
  metricText: {fontSize: 11, lineHeight: 17, color: colors.text, fontVariant: ['tabular-nums']},
  reason: {flexDirection: 'row', alignItems: 'center', gap: 4},
  reasonText: {fontSize: 11, lineHeight: 16, fontWeight: '700', color: colors.leaf, flexShrink: 1},
  areaText: {fontSize: 11, lineHeight: 16, color: colors.muted},
  heartTarget: {position: 'absolute', top: 2, right: 2, minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', zIndex: 2},
  heartCircle: {width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center'},
});
