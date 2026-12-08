import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { RouteSummary } from '@walkie/shared';
import { areaName, difficultyOf, HOLD_TEXT, measuredFigures, routeTitleLine, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { colors, elevation, radii, spacing } from '../theme';
import { DifficultyBadge } from './DifficultyBadge';
import { RouteTrace } from './RouteTrace';
import { Icon } from './ui';

// F6C C4: the two catalogue card shapes of Home and Raziskuj, in the F5P card language: soft mint "terrain" panel with the route's own
// trace instead of a photograph, a quiet unreviewed chip, honest difficulty, measured figures only and no walking time.
type CardProps = {
  route: RouteSummary; onSelect: (id: string) => void; favorite: boolean; favoritesBusy: boolean; onToggleFavorite: (id: string) => void;
  /** F5P: why this route is suggested (sourced data only). */
  reason?: string | undefined;
  /** "12 km od tebe" when Raziskuj is filtered by position. */
  distanceLabel?: string | undefined;
};

function Heart({route, favorite, favoritesBusy, onToggleFavorite}: Pick<CardProps, 'route' | 'favorite' | 'favoritesBusy' | 'onToggleFavorite'>) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${favorite ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
    accessibilityState={{selected: favorite, disabled: favoritesBusy, busy: favoritesBusy}} disabled={favoritesBusy}
    onPress={event => {event?.stopPropagation(); onToggleFavorite(route.id);}} style={({pressed}) => [styles.heartTarget, pressed && styles.pressed]}>
    <View style={styles.heartCircle}>{favoritesBusy ? <ActivityIndicator size="small" color={colors.primary} />
      : <Icon name={favorite ? 'heart' : 'heart-outline'} size={22} color={colors.forest} />}</View>
  </Pressable>;
}
function Figures({route}: {route: RouteSummary}) {
  const figures = measuredFigures(route).filter(figure => figure.key === 'distance' || figure.key === 'ascent');
  return <View style={styles.figures}>{figures.map((figure, i) => <View key={figure.key} accessible accessibilityLabel={`${figure.label}: ${figure.value}`} style={[styles.figure, i > 0 && styles.figureDivider]}>
    <Text style={styles.figureText}>{figure.value}</Text></View>)}</View>;
}

/** A compact card for a horizontal rail on Home. */
export const RailCard = memo(function RailCard(props: CardProps) {
  const {route, onSelect, reason} = props;
  return <View testID={`rail-card-${route.id}`} style={[styles.rail, elevation.card]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Podrobnosti: ${route.name}`}
      accessibilityHint={`${routeTitleLine(route)}. ${UNREVIEWED_LABEL}. Odpre podrobnosti poti iz kataloga.`}
      accessibilityValue={{text: measuredFigures(route).filter(f => f.key === 'distance' || f.key === 'ascent').map(f => `${f.label}: ${f.value}`).join('. ')}}
      onPress={() => onSelect(route.id)} style={({pressed}) => [styles.railPress, pressed && styles.pressed]}>
      <View style={styles.railBand}><RouteTrace overview={route.overview} width={208} height={72} />
        <View style={styles.chip}><Text style={styles.chipText}>{UNREVIEWED_LABEL}</Text></View></View>
      <View style={styles.railBody}>
        <Text style={styles.railTitle} numberOfLines={2}>{route.name}</Text>
        <Text style={styles.sub} numberOfLines={1}>{areaName(route)}</Text>
        <Figures route={route} />
        <DifficultyBadge difficulty={difficultyOf(route)} />
        {reason && <View style={styles.reason}><Icon name="star-four-points-outline" size={12} color={colors.leaf} /><Text style={styles.reasonText} numberOfLines={2}>{reason}</Text></View>}
      </View>
    </Pressable>
    <Heart {...props} />
  </View>;
});

/** A full-width result row for Raziskuj. */
export const RouteRow = memo(function RouteRow(props: CardProps) {
  const {route, onSelect, reason, distanceLabel} = props;
  const held = route.holds[0];
  return <View testID={`route-row-${route.id}`} style={[styles.row, elevation.card]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Podrobnosti: ${route.name}`}
      accessibilityHint={`${routeTitleLine(route)}. ${UNREVIEWED_LABEL}. Odpre podrobnosti poti iz kataloga.`}
      accessibilityValue={{text: measuredFigures(route).filter(f => f.key === 'distance' || f.key === 'ascent').map(f => `${f.label}: ${f.value}`).join('. ')}}
      onPress={() => onSelect(route.id)} style={({pressed}) => [styles.rowPress, pressed && styles.pressed]}>
      <View style={styles.rowTrace}><RouteTrace overview={route.overview} width={84} height={84} /></View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={2}>{route.name}</Text>
        <Text style={styles.sub} numberOfLines={1}>{routeTitleLine(route)}{distanceLabel ? ` · ${distanceLabel}` : ''}</Text>
        <Figures route={route} />
        <View style={styles.badges}><DifficultyBadge difficulty={difficultyOf(route)} />
          <View style={styles.chipSoft}><Text style={styles.chipSoftText}>{UNREVIEWED_LABEL}</Text></View></View>
        {reason && <View style={styles.reason}><Icon name="star-four-points-outline" size={12} color={colors.leaf} /><Text style={styles.reasonText} numberOfLines={2}>{reason}</Text></View>}
        {held && <View testID={`route-row-hold-${route.id}`} style={styles.hold}><Icon name="alert-circle-outline" size={13} color={colors.amber} />
          <Text style={styles.holdText}>{HOLD_TEXT[held]} Ne predlagamo je, dokler je nihče ne pregleda.</Text></View>}
      </View>
    </Pressable>
    <Heart {...props} />
  </View>;
});

const styles = StyleSheet.create({
  pressed: {opacity: 0.85},
  chip: {position: 'absolute', top: 8, left: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.85)'},
  chipText: {fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
  chipSoft: {paddingHorizontal: 8, paddingVertical: 4, borderRadius: 18, backgroundColor: colors.canvas},
  chipSoftText: {fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.muted},
  figures: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center'},
  figure: {flexDirection: 'row', alignItems: 'center'}, figureDivider: {borderLeftWidth: StyleSheet.hairlineWidth, borderColor: '#bcc9be', marginLeft: 6, paddingLeft: 6},
  figureText: {fontSize: 12, lineHeight: 18, color: colors.text, fontVariant: ['tabular-nums']},
  sub: {fontSize: 11, lineHeight: 16, color: colors.muted},
  reason: {flexDirection: 'row', alignItems: 'center', gap: 4}, reasonText: {fontSize: 11, lineHeight: 16, fontWeight: '700', color: colors.leaf, flexShrink: 1},
  hold: {flexDirection: 'row', alignItems: 'flex-start', gap: 4}, holdText: {fontSize: 11, lineHeight: 16, color: colors.amber, flexShrink: 1},
  heartTarget: {position: 'absolute', top: 2, right: 2, minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', zIndex: 2},
  heartCircle: {width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center'},
  rail: {width: 232, borderRadius: 19, backgroundColor: colors.surface},
  railPress: {borderRadius: 19, overflow: 'hidden', minHeight: 48},
  railBand: {height: 84, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center'},
  railBody: {padding: 10, gap: 5},
  railTitle: {fontSize: 16, lineHeight: 20, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  row: {borderRadius: 19, backgroundColor: colors.surface},
  rowPress: {flexDirection: 'row', gap: 12, padding: 10, borderRadius: 19, minHeight: 104},
  rowTrace: {width: 84, height: 84, borderRadius: radii.control, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  rowBody: {flex: 1, gap: 4, paddingRight: 36},
  rowTitle: {fontSize: 16, lineHeight: 20, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  badges: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm},
});
