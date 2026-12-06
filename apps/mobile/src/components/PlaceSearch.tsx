import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PlaceCandidate } from '@walkie/shared';
import { Button, Icon, InlineStatus, type IconName } from './ui';
import { colors, radii, spacing, typography } from '../theme';
import { placeStrings as t } from '../strings';
import { currentPoint, type LocationFailure } from '../device-location';
import type { PlaceSearchSession } from '../use-place-search';

export type RoleOption<Role extends string> = {key: Role; label: string};
const kindIcons: Record<PlaceCandidate['kind'], IconName> = {peak: 'summit', hut: 'home-roof', trailhead: 'sign-direction', pass: 'terrain',
  lake: 'waves', place: 'map-marker-outline', address: 'home-map-marker'};

/** F5S search field + ranked results + optional one-shot "my location". Purely presentational: it dispatches
 * onChoose / onLocate to the screen and never changes the route draft itself. Visual design is intentionally minimal. */
export function PlaceSearch<Role extends string>({search, roles, role, onRole, onChoose, onLocate, notice, banner, onCancelBanner, full = false}: {
  search: PlaceSearchSession; roles: RoleOption<Role>[]; role: Role; onRole: (role: Role) => void;
  onChoose: (place: PlaceCandidate) => void; onLocate: (point: {latitude: number; longitude: number}) => void;
  /** Outcome of the last choice ("Dodano: …" / limit message). */
  notice?: string | null; banner?: string | null; onCancelBanner?: () => void; full?: boolean;
}) {
  const {state} = search;
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<LocationFailure | null>(null);
  async function locate() {
    if (locating) return;
    setLocating(true); setLocationError(null);
    const result = await currentPoint();
    setLocating(false);
    if (result.ok) onLocate(result.point); else setLocationError(result.reason);
  }
  return <View style={styles.wrap}>
    <Text accessibilityRole="header" style={typography.heading}>{t.heading}</Text>
    {banner && <View style={styles.banner}><Text style={styles.bannerText}>{banner}</Text>
      {onCancelBanner && <Button title={t.cancelReplace} variant="ghost" onPress={onCancelBanner} />}</View>}
    <View style={styles.inputRow}>
      <Icon name="magnify" size={20} color={colors.muted} />
      <TextInput accessibilityLabel={t.label} accessibilityHint={t.hint} placeholder={t.placeholder} placeholderTextColor={colors.muted}
        value={search.text} onChangeText={search.setText} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
        maxLength={80} style={styles.input} testID="place-search-input" />
      {search.text.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t.clear} onPress={search.reset} style={styles.clear}>
        <Icon name="close" size={18} color={colors.muted} /></Pressable>}
    </View>
    {roles.length > 1 && <View style={styles.roles} accessibilityRole="radiogroup" accessibilityLabel={t.addAs}>
      {roles.map(option => <Pressable key={option.key} accessibilityRole="radio" accessibilityState={{selected: role === option.key}}
        onPress={() => onRole(option.key)} style={[styles.chip, role === option.key && styles.chipOn]}>
        <Text style={[styles.chipText, role === option.key && styles.chipTextOn]}>{option.label}</Text></Pressable>)}
    </View>}
    <View accessibilityLiveRegion="polite">
      {state.kind === 'loading' && <View style={styles.status}><ActivityIndicator size="small" color={colors.leaf} accessibilityLabel={t.loading} /><Text style={typography.caption}>{t.loading}</Text></View>}
      {state.kind === 'empty' && <InlineStatus message={state.partial ? t.emptyPartial : t.empty} />}
      {state.kind === 'error' && <InlineStatus kind="error" message={state.message || t.errors.unavailable} />}
      {notice && <InlineStatus icon="check-circle-outline" message={notice} />}
    </View>
    {state.kind === 'results' && <View>
      {state.partial && <InlineStatus message={t.partial} />}
      {state.results.map(place => {
        const kind = t.kinds[place.kind];
        return <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={t.result(place.name, kind, place.context, place.elevationMeters)}
          disabled={full} accessibilityState={{disabled: full}} onPress={() => onChoose(place)} style={({pressed}) => [styles.row, pressed && styles.pressed]} testID="place-result">
          <Icon name={kindIcons[place.kind]} size={20} color={colors.leaf} />
          <View style={styles.rowText}>
            <Text style={styles.name} numberOfLines={2}>{place.name}</Text>
            <Text style={typography.caption} numberOfLines={2}>{[kind, place.context, place.elevationMeters === null ? null : t.elevation(place.elevationMeters)].filter(Boolean).join(' · ')}</Text>
          </View>
        </Pressable>;
      })}
      <Text style={typography.caption}>{state.attributions.map(key => t.attribution[key]).join(' · ')}</Text>
    </View>}
    {(state.kind === 'results' || state.kind === 'empty') && <Button title={t.moreRemote} variant="ghost" icon="map-search-outline" onPress={search.searchRemote} />}
    {state.kind === 'error' && <Button title={t.retry} variant="secondary" icon="refresh" onPress={search.retry} />}
    {full && <InlineStatus message={t.limit} />}
    <Text style={typography.caption}>{t.scope} {t.pickOnMap}</Text>
    <Button title={locating ? t.locating : t.myLocation} variant="secondary" icon="crosshairs-gps" busy={locating} disabled={locating || full} onPress={() => void locate()} />
    {locationError && <View>
      <InlineStatus kind="error" message={t.location[locationError]} />
      {locationError === 'blocked' && <Button title={t.openSettings} variant="ghost" onPress={() => void Linking.openSettings()} />}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  wrap: {gap: spacing.sm},
  inputRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 48, borderRadius: radii.control,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface},
  input: {flex: 1, minHeight: 44, fontSize: 16, color: colors.text},
  clear: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  roles: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs},
  chip: {minHeight: 44, paddingHorizontal: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: colors.divider, justifyContent: 'center', backgroundColor: colors.surface},
  chipOn: {backgroundColor: colors.soft, borderColor: colors.leaf},
  chipText: {fontSize: 14, color: colors.text}, chipTextOn: {fontWeight: '700'},
  status: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider},
  rowText: {flex: 1, gap: 2}, name: {fontSize: 16, fontWeight: '600', color: colors.text}, pressed: {opacity: 0.6},
  banner: {gap: spacing.xs, padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.soft},
  bannerText: {fontSize: 14, fontWeight: '600', color: colors.text},
});
