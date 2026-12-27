import { memo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ListedRoute } from '@walkie/shared';
import { HOLD_TEXT, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { figuresLine } from '../my-routes/format';
import { IconAction, RouteRow, Thumb, StatusLabel } from '../my-routes/parts';
import { routePhoto } from '../route-photos';
import { allRoutesStrings as t, homeStrings, myRoutesStrings } from '../strings';
import { colors, elevation, spacing, typography } from '../theme';
import { RouteTrace } from './RouteTrace';
import { Icon } from './ui';

// UI4 §5: one row and one card for a route from either source, so "Vse poti", its map, Home and "Shranjene" show the same figures.
type Props = {
  route: ListedRoute; onOpen: (route: ListedRoute) => void;
  favorite: boolean; favoritesBusy: boolean; onToggleFavorite: (id: string) => void;
};
const unreviewed = (route: ListedRoute) => route.origin.kind === 'catalogue';
const spokenOf = (route: ListedRoute, ...more: (string | undefined)[]) => [figuresLine(route).spoken, unreviewed(route) ? UNREVIEWED_LABEL : undefined, ...more].filter(Boolean).join('. ');

export const ListedRouteRow = memo(function ListedRouteRow({route, onOpen, favorite, favoritesBusy, onToggleFavorite, first, away, testID}: Props & {first: boolean; /** "12 km od tebe" */ away?: string | undefined; testID: string}) {
  const hold = route.holds[0], warning = hold ? `${HOLD_TEXT[hold]} ${t.heldRow}` : undefined;
  return <RouteRow testID={testID} first={first} title={route.name} figures={figuresLine(route).text} note={away} warning={warning} status={unreviewed(route) ? 'unreviewed' : null}
    thumb={<Thumb photo={routePhoto(route.id)} line={route.overview ?? undefined} />} label={myRoutesStrings.details(route.name)} spoken={spokenOf(route, away, warning)} onPress={() => onOpen(route)}
    action={<IconAction icon={favorite ? 'heart' : 'heart-outline'} label={favorite ? t.unsave(route.name) : t.save(route.name)} color={favorite ? colors.route : colors.muted}
      selected={favorite} disabled={favoritesBusy} onPress={() => onToggleFavorite(route.id)} />} />;
});

const CARD = 216, BAND = 104;
/** A card in the sideways row on Home. */
export const ListedRouteCard = memo(function ListedRouteCard({route, onOpen, favorite, favoritesBusy, onToggleFavorite, reason}: Props & {/** F5P: why this route is suggested. */ reason?: string | undefined}) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? undefined : routePhoto(route.id);
  return <View testID={`home-card-${route.id}`} style={[styles.card, elevation.card]}>
    <Pressable accessibilityRole="button" accessibilityLabel={myRoutesStrings.details(route.name)} accessibilityValue={{text: spokenOf(route, reason && `Predlagano: ${reason}`)}} onPress={() => onOpen(route)}
      style={({pressed}) => [styles.press, pressed && styles.pressed]}>
      <View style={styles.band}>
        {photo ? <Image testID={`home-photo-${route.id}`} source={photo} resizeMode="cover" accessible={false} style={styles.photo} onError={() => setFailed(true)} />
          : route.overview ? <RouteTrace overview={route.overview} width={CARD} height={BAND} pad={14} maxPoints={48} /> : <><Icon name="terrain" size={32} /><Text style={typography.caption}>{homeStrings.photoUnavailable}</Text></>}
      </View>
      <View style={styles.body}>
        <Text style={typography.heading}>{route.name}</Text>
        <Text style={styles.figures}>{figuresLine(route).text}</Text>
        {unreviewed(route) && <StatusLabel status="unreviewed" />}
        {reason && <Text testID={`home-reason-${route.id}`} style={styles.reason}>{reason}</Text>}
      </View>
    </Pressable>
    {/* A sibling of the route action: saving never opens the route. */}
    <Pressable accessibilityRole="button" accessibilityLabel={favorite ? t.unsave(route.name) : t.save(route.name)} accessibilityState={{selected: favorite, disabled: favoritesBusy, busy: favoritesBusy}}
      disabled={favoritesBusy} onPress={() => onToggleFavorite(route.id)} style={({pressed}) => [styles.heart, pressed && styles.pressed]}>
      <View style={styles.heartCircle}>{favoritesBusy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name={favorite ? 'heart' : 'heart-outline'} size={22} color={colors.forest} />}</View>
    </Pressable>
  </View>;
});
const styles = StyleSheet.create({
  card: {width: CARD, borderRadius: 19, backgroundColor: colors.surface}, press: {borderRadius: 19, overflow: 'hidden', flexGrow: 1}, pressed: {opacity: 0.85},
  band: {height: BAND, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center'},
  // Both dimensions override Image's bundled intrinsic size on iOS and Android.
  photo: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  body: {padding: spacing.md, gap: spacing.xs}, figures: {fontSize: 13, lineHeight: 18, color: colors.text, fontVariant: ['tabular-nums']},
  reason: {fontSize: 12, lineHeight: 17, fontWeight: '700', color: colors.leaf},
  heart: {position: 'absolute', top: 2, right: 2, width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  heartCircle: {width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center'},
});
