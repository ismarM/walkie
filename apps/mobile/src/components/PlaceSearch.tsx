import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PlaceCandidate } from '@walkie/shared';
import { Button, Icon, InlineStatus, type IconName } from './ui';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { newRouteStrings, placeStrings as t } from '../strings';
import { currentPoint, type LocationFailure } from '../device-location';
import type { PlaceSearchSession } from '../use-place-search';

const kindIcons: Record<PlaceCandidate['kind'], IconName> = {peak: 'summit', hut: 'home-roof', trailhead: 'sign-direction', pass: 'terrain',
  lake: 'waves', place: 'map-marker-outline', address: 'home-map-marker'};

/** F5S/UI6: the search opened over the map. Purely presentational: it dispatches onChoose / onLocate and never changes the route itself.
 * It is a view and not a Modal, so it can open right after a sheet closes (iOS shows one modal at a time). */
export function PlaceSearch({search, onChoose, onLocate, onClose, replacing = null, onPickOnMap, full = false}: {
  search: PlaceSearchSession; onChoose: (place: PlaceCandidate) => void; onLocate: (point: {latitude: number; longitude: number}) => void; onClose: () => void;
  /** The name of the point that a choice replaces. */
  replacing?: string | null; onPickOnMap?: () => void; full?: boolean;
}) {
  const {state} = search;
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationFailure | null>(null);
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => handler.remove();
  }, [onClose]);
  async function locate() {
    if (locating) return;
    setLocating(true); setLocationError(null);
    const result = await currentPoint();
    setLocating(false);
    if (result.ok) onLocate(result.point); else setLocationError(result.reason);
  }
  return <View testID="place-search" accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.screen}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onClose} style={({pressed}) => [styles.back, elevation.card, pressed && styles.pressed]}>
          <Icon name="chevron-left" size={26} />
        </Pressable>
        <View style={[styles.inputRow, elevation.card]}>
          <Icon name="magnify" size={22} />
          <TextInput autoFocus accessibilityLabel={t.label} accessibilityHint={t.hint} placeholder={t.placeholder} placeholderTextColor={colors.muted}
            value={search.text} onChangeText={search.setText} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
            maxLength={80} style={styles.input} testID="place-search-input" />
          {search.text.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t.clear} onPress={search.reset} style={styles.clear}>
            <Icon name="close" size={20} /></Pressable>}
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {replacing && <Text style={styles.replacing}>{t.replacing(replacing)}</Text>}
        {full && <InlineStatus message={newRouteStrings.limit} />}
        <View style={[styles.card, elevation.card]}>
          {state.kind === 'results' && state.results.map(place => {
            const kind = t.kinds[place.kind];
            return <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={t.result(place.name, kind, place.context, place.elevationMeters)}
              disabled={full} accessibilityState={{disabled: full}} onPress={() => onChoose(place)} style={({pressed}) => [styles.row, styles.divided, pressed && styles.pressed]} testID="place-result">
              <View style={styles.chip}><Icon name={kindIcons[place.kind]} size={20} /></View>
              <View style={styles.rowText}>
                <Text style={typography.heading} numberOfLines={2}>{place.name}</Text>
                <Text style={typography.caption} numberOfLines={2}>{[kind, place.context, place.elevationMeters === null ? null : t.elevation(place.elevationMeters)].filter(Boolean).join(' · ')}</Text>
              </View>
            </Pressable>;
          })}
          <Pressable accessibilityRole="button" accessibilityLabel={t.myLocation} accessibilityState={{disabled: locating || full, busy: locating}} disabled={locating || full}
            onPress={() => void locate()} style={({pressed}) => [styles.row, pressed && styles.pressed, full && styles.off]}>
            <View style={styles.chip}>{locating ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="crosshairs-gps" size={20} />}</View>
            <Text style={[typography.heading, styles.rowText]}>{locating ? t.locating : t.myLocationLabel}</Text>
          </Pressable>
        </View>
        <View accessibilityLiveRegion="polite" style={styles.states}>
          {state.kind === 'loading' && <View style={styles.status}><ActivityIndicator size="small" color={colors.leaf} accessibilityLabel={t.loading} /><Text style={typography.caption}>{t.loading}</Text></View>}
          {state.kind === 'empty' && <InlineStatus message={state.partial ? t.emptyPartial : t.empty} />}
          {state.kind === 'error' && <InlineStatus kind="error" message={state.message || t.errors.unavailable} />}
          {state.kind === 'results' && state.partial && <InlineStatus message={t.partial} />}
        </View>
        {locationError && <InlineStatus kind="error" message={t.location[locationError]} />}
        {locationError === 'blocked' && <Button title={t.openSettings} variant="ghost" onPress={() => void Linking.openSettings()} />}
        {(state.kind === 'results' || state.kind === 'empty') && <Button title={t.moreRemote} variant="ghost" icon="map-search-outline" onPress={search.searchRemote} />}
        {state.kind === 'error' && <Button title={t.retry} variant="secondary" icon="refresh" onPress={search.retry} />}
        {onPickOnMap && <Button title={t.pickOnMap} variant="ghost" icon="gesture-tap" onPress={onPickOnMap} />}
        <Text style={typography.caption}>{[t.scope, ...(state.kind === 'results' ? state.attributions.map(key => t.attribution[key]) : [])].join(' ')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;
}
const styles = StyleSheet.create({
  screen: {...StyleSheet.absoluteFill, backgroundColor: colors.canvas}, fill: {flex: 1},
  top: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md},
  back: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  inputRow: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.lg, paddingRight: spacing.xs, minHeight: 48, borderRadius: radii.card, backgroundColor: colors.surface},
  input: {flex: 1, minHeight: 48, fontSize: 16, color: colors.text},
  clear: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  content: {paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.md},
  replacing: {...typography.heading, paddingHorizontal: spacing.xs},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: spacing.lg},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm},
  divided: {borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider},
  chip: {width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft},
  rowText: {flex: 1, gap: 2}, states: {gap: spacing.sm},
  status: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44}, pressed: {opacity: 0.6}, off: {opacity: 0.45},
});
