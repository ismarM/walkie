import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { RouteInfoSheet } from '../components/RouteInfoSheet';
import { RouteMapCard, type RouteMapState } from '../components/RouteMapCard';
import { RouteStatusButton } from '../components/RouteStatusChip';
import { Button, Icon, InlineStatus } from '../components/ui';
import { useSharedFavorites } from '../FavoritesProvider';
import type { RouteInfo } from '../route-info';
import { routePhoto } from '../route-photos';
import { detailsStrings as t } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';

/** UI5: the details of any route. Where the data comes from is decided by the caller (`PhotoRouteDetails`, `CatalogueRouteDetails`, `RemoteRouteDetails`). */
export function RouteDetailsScreen({info, map, note, active = true, onBack, onView3D, onPlan}: {
  info: RouteInfo; map: RouteMapState; /** Quiet line under the map, for example that the route works offline. */ note?: string | undefined;
  active?: boolean; onBack: () => void; onView3D: () => void; /** Null while the route is not loaded. */ onPlan: (() => void) | null;
}) {
  const favorites = useSharedFavorites(), insets = useSafeAreaInsets(), {width, fontScale} = useWindowDimensions();
  const [photoFailed, setPhotoFailed] = useState(false), [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => { if (!active) setSheetOpen(false); }, [active]);
  const photo = routePhoto(info.id), saved = favorites.ids.includes(info.id), busy = !favorites.ready || favorites.busy;
  const sides = {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)};
  const stacked = fontScale > 1.3 || width < 340;
  return <View style={styles.root}>
    <ScrollView testID="route-details-scroll" contentInsetAdjustmentBehavior="never" contentContainerStyle={{paddingBottom: spacing.xl}}>
      <View testID="details-hero" style={[styles.hero, sides, {minHeight: photo ? Math.min(420, Math.max(300, width * 0.85)) : 230}]}>
        {photo && !photoFailed ? <>
          <Image testID="details-photo" source={photo} resizeMode="cover" accessible={false} style={styles.fill} onError={() => setPhotoFailed(true)} />
          <Image testID="details-shade" source={require('../../assets/hero-shade.png')} resizeMode="stretch" accessible={false} style={styles.fill} />
        </> : <Image source={require('../../assets/topo.png')} resizeMode="cover" accessible={false} style={[styles.fill, styles.contours]} />}
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}><Icon name="chevron-left" size={28} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={saved ? t.unsave(info.name) : t.save(info.name)} accessibilityState={{selected: saved, disabled: busy, busy}} disabled={busy}
            onPress={() => favorites.toggle(info.id)} style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color={colors.primary} /> : <Icon name={saved ? 'heart' : 'heart-outline'} size={25} />}</Pressable>
        </View>
        <View style={styles.space} />
        {photoFailed && <Text style={styles.area}>{t.photoUnavailable}</Text>}
        <Text accessibilityRole="header" style={styles.title}>{info.name}</Text>
        <View style={styles.place}><Text style={styles.area}>{info.area}</Text><DifficultyBadge difficulty={info.difficulty} /></View>
      </View>
      <View style={[styles.body, sides]}>
        <View style={[styles.figures, elevation.card]}>
          <View testID="details-figures" style={[styles.figureRow, stacked && styles.figureColumn]}>
            {info.figures.map(figure => <View key={figure.label} accessible accessibilityLabel={figure.spoken} style={stacked ? styles.figureLine : styles.figure}>
              <Text style={styles.value}>{figure.value}</Text><Text style={typography.caption}>{figure.label}</Text></View>)}
          </View>
          {info.figuresNote && <Text style={styles.note}>{info.figuresNote}</Text>}
        </View>
        <View style={styles.group}>
          <Text testID="details-direction" style={typography.body}>{info.direction}</Text>
          {info.status && <RouteStatusButton testID="details-status" status={info.status} />}
        </View>
        {info.holds.length > 0 && <View testID="details-hold" accessible accessibilityLabel={info.holds.join(' ')} style={styles.hold}>
          <Icon name="alert-circle-outline" size={20} color={colors.amber} />
          <View style={styles.holdText}>{info.holds.map(line => <Text key={line} style={styles.amber}>{line}</Text>)}</View>
        </View>}
        {favorites.error && <View style={styles.group}><InlineStatus kind="error" message={favorites.error} />
          <Button title={t.retrySaved} busy={favorites.busy} variant="secondary" onPress={favorites.retry} /></View>}
        <RouteMapCard map={map} active={active} onOpen3D={onView3D} />
        {note && <Text testID="details-note" style={styles.note}>{note}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={t.sheet} accessibilityState={{disabled: !info.sheet}} disabled={!info.sheet} onPress={() => setSheetOpen(true)}
          style={({pressed}) => [styles.more, pressed && styles.pressed]}>
          <Text style={[styles.moreText, !info.sheet && styles.off]}>{t.sheet}</Text><Icon name="chevron-right" size={24} color={info.sheet ? colors.primary : colors.disabledText} /></Pressable>
        {info.photoCredit && <Text testID="details-photo-credit" style={styles.note}>{info.photoCredit}</Text>}
      </View>
    </ScrollView>
    {/* Under the scrolling part, not over it, so it never covers content (AC11). */}
    <View style={[styles.bar, elevation.floating, sides, {paddingBottom: Math.max(insets.bottom, spacing.md)}]}>
      <Button title={t.plan} icon="calendar-check-outline" disabled={!onPlan} onPress={() => onPlan?.()} /></View>
    {sheetOpen && info.sheet && <RouteInfoSheet sheet={info.sheet} onClose={() => setSheetOpen(false)} />}
  </View>;
}

/** The route itself cannot be shown: a plain message, an optional retry and Back. */
export function RouteDetailsMessage({title, text, loading = false, onRetry, onBack}: {title?: string; text: string; loading?: boolean; onRetry?: (() => void) | undefined; onBack: () => void}) {
  return <View testID="route-details-message" style={styles.message}>
    {title && <Text accessibilityRole="header" style={typography.title}>{title}</Text>}
    {loading ? <InlineStatus kind="loading" message={text} /> : <Text style={typography.body}>{text}</Text>}
    {onRetry && <Button title={t.retry} icon="refresh" onPress={onRetry} />}
    <Button title={t.back} icon="arrow-left" variant={loading ? 'ghost' : 'secondary'} onPress={onBack} />
  </View>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas}, message: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas},
  hero: {backgroundColor: colors.forest, overflow: 'hidden', paddingTop: spacing.sm, paddingBottom: 44, gap: spacing.sm}, // the top inset is painted by App.tsx,
  // Both dimensions override Image's bundled intrinsic size on iOS and Android.
  fill: {position: 'absolute', left: 0, top: 0, width: '100%', height: '100%'}, contours: {opacity: 0.16},
  controls: {flexDirection: 'row', justifyContent: 'space-between'}, space: {flexGrow: 1, minHeight: spacing.xl},
  circle: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface}, pressed: {opacity: 0.8},
  title: {color: colors.onForest, fontSize: 32, lineHeight: 37, fontWeight: '800', letterSpacing: -0.8},
  place: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm}, area: {color: colors.onForest, fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1},
  body: {gap: spacing.lg, marginTop: -28}, group: {gap: spacing.xs},
  figures: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.sm}, figureRow: {flexDirection: 'row', justifyContent: 'space-around', gap: spacing.sm}, figureColumn: {flexDirection: 'column'},
  figure: {alignItems: 'center', flexShrink: 1}, figureLine: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.sm},
  value: {...typography.metric}, note: {...typography.caption, fontSize: 12, lineHeight: 17},
  hold: {flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine}, holdText: {flex: 1, gap: 2}, amber: {...typography.caption, color: colors.amber},
  more: {minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm}, moreText: {...typography.heading, flexShrink: 1}, off: {color: colors.disabledText},
  bar: {backgroundColor: colors.surface, paddingTop: spacing.md, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card},
});
