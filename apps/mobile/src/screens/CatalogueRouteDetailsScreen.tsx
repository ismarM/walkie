import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, formatSlovenianNumber, type RouteDetail } from '@walkie/shared';
import { areaName, difficultyOf, HOLD_NOTE, HOLD_TEXT, itineraryOf, regionName, sourceLinks, START_LABEL, UNREVIEWED_EXPLANATION, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { CatalogueFigures, CatalogueMapCard, CatalogueProfile } from '../components/CatalogueRouteSections';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { Button, Disclosure, Icon, InlineStatus } from '../components/ui';
import { SectionTitle } from '../components/RouteDetailsSections';
import { useSharedFavorites } from '../FavoritesProvider';
import { colors, elevation, radii, spacing, typography } from '../theme';

// F6C C3: details of a catalogue route. Same structure and tone as the approved Details screen (forest header, quiet cards,
// a grounded sources footer), without a photograph. It never says "verified": every route is "Nepregledano" until a person signs it.
export function CatalogueRouteDetailsScreen({detail, source, outdated, onBack, onView3D, onPlan, active = true}: {
  detail: RouteDetail; source: 'cache' | 'network'; outdated: boolean; active?: boolean; onBack: () => void; onView3D: () => void; onPlan?: () => void;
}) {
  const favorites = useSharedFavorites();
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const [linkError, setLinkError] = useState(false);
  const saved = favorites.ids.includes(detail.id);
  const busy = !favorites.ready || favorites.busy;
  const itinerary = itineraryOf(detail);
  const region = regionName(detail);
  const links = sourceLinks(detail);
  async function open(url: string) { setLinkError(false); try { await Linking.openURL(url); } catch { setLinkError(true); } }
  return <ScrollView testID="catalogue-details-scroll" contentInsetAdjustmentBehavior="never" style={{backgroundColor: colors.forestDeep}} contentContainerStyle={{backgroundColor: colors.canvas}}>
    <View testID="catalogue-details-hero" style={[styles.hero, {minHeight: Math.min(300, Math.max(220, width * 0.6))}]}>
      <Image source={require('../../assets/topo.png')} resizeMode="cover" accessible={false} pointerEvents="none" style={[styles.fill, {opacity: 0.16}]} />
      <View style={[styles.controls, {paddingTop: insets.top + spacing.sm, paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right)}]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nazaj na prejšnji zaslon" onPress={onBack} style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}>
          <Icon name="chevron-left" size={28} /></Pressable>
        <View style={{flexDirection: 'row', gap: spacing.sm}}>
          <Pressable accessibilityRole="button" accessibilityLabel="Deli pot" style={styles.circle}
            onPress={() => { void Share.share({message: `${detail.name} · ${detail.provenance.osm.url}`}).catch(() => setLinkError(true)); }}>
            <Icon name="share-variant-outline" size={23} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`${saved ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${detail.name}`}
            accessibilityState={{selected: saved, disabled: busy, busy}} disabled={busy} onPress={() => favorites.toggle(detail.id)}
            style={({pressed}) => [styles.circle, elevation.card, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color={colors.primary} /> : <Icon name={saved ? 'heart' : 'heart-outline'} size={25} />}</Pressable>
        </View>
      </View>
      <View style={{flexGrow: 1, minHeight: 20}} />
      <View style={[styles.heroText, {paddingLeft: Math.max(20, insets.left), paddingRight: Math.max(20, insets.right)}]}>
        <Text style={styles.tag}>SLOVENIJA / POTI IZ KATALOGA</Text>
        <Text accessibilityRole="header" style={styles.title}>{detail.name}</Text>
        <View style={styles.region}><Icon name="map-marker-outline" color={colors.onForestMuted} size={17} />
          <Text style={styles.regionText}>{[areaName(detail), region].filter(Boolean).join(' · ')}</Text></View>
      </View>
    </View>
    <View style={[styles.body, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right)}]}>
      {(outdated || source === 'cache') && <View testID="catalogue-offline-note"><InlineStatus kind="info"
        message={outdated ? 'Prikazan je starejši shranjen zapis te poti; novejšega ni mogoče naložiti.' : 'Pot je shranjena v napravi in deluje tudi brez povezave.'} /></View>}
      <View style={styles.chips}>
        <View testID="catalogue-status-chip" accessible accessibilityLabel={`${UNREVIEWED_LABEL}. ${UNREVIEWED_EXPLANATION}`} style={styles.statusChip}>
          <Icon name="account-search-outline" size={15} color={colors.forest} /><Text style={styles.statusText}>{UNREVIEWED_LABEL}</Text></View>
        <DifficultyBadge difficulty={difficultyOf(detail)} />
      </View>
      {detail.holds.length > 0 && <View testID="catalogue-hold-notice" style={styles.hold}>
        <Icon name="alert-circle-outline" size={20} color={colors.amber} />
        <View style={{flex: 1, gap: 2}}>{detail.holds.map(hold => <Text key={hold} style={styles.holdText}>{HOLD_TEXT[hold]}</Text>)}<Text style={styles.holdText}>{HOLD_NOTE}</Text></View>
      </View>}
      <Text style={styles.editorial}>{detail.description.text}</Text>
      {itinerary && <View style={styles.itinerary}><Icon name="map-marker-path" size={22} /><Text style={styles.itineraryText}>{itinerary}</Text></View>}
      <Text style={styles.itineraryText}>Začetek: {START_LABEL[detail.startAccess]}{detail.destination.name ? ` · cilj: ${detail.destination.name}` : ''}. {formatHikingDistance(detail.distanceMeters)}{detail.ascentMeters === null ? '' : `, vzpon ${formatSlovenianNumber(detail.ascentMeters)} m`}.</Text>
      {favorites.error && <InlineStatus kind="error" message={favorites.error} />}
      {onPlan && <Button title="Načrtuj pohod" icon="calendar-check-outline" onPress={onPlan} />}
      <CatalogueFigures detail={detail} />
      <View style={{gap: 14}}>
        <SectionTitle kicker="POGLEJ, KAM GREŠ" title="Raziskuj teren" />
        <CatalogueMapCard detail={detail} active={active} onOpen3D={onView3D} />
        <CatalogueProfile detail={detail} />
        {detail.keyPoints.length > 0 && <View testID="catalogue-key-points" style={styles.keyPoints}>
          <Text style={styles.kicker}>Na poti</Text>
          {detail.keyPoints.map(point => <View key={point.osmId} style={styles.keyRow}><Text style={styles.keyLabel} numberOfLines={1}>{point.label}</Text>
            <Text style={styles.keyAlong}>{formatHikingDistance(point.alongMeters)}</Text></View>)}
        </View>}
      </View>
      <Text style={styles.fine}>Načrt uporabi natančno črto te poti. Poti ne računamo znova.</Text>
    </View>
    <View style={[styles.sources, {paddingLeft: Math.max(spacing.lg, insets.left), paddingRight: Math.max(spacing.lg, insets.right), paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.lg}]}>
      <Image source={require('../../assets/topo.png')} resizeMode="cover" accessible={false} pointerEvents="none" style={[styles.fill, {opacity: 0.1}]} />
      <Text style={styles.sourcesNote}>{UNREVIEWED_EXPLANATION}</Text>
      <Disclosure title="O poti in preverjanju" summary="Samodejne preveritve">
        {detail.checks.map(check => <View key={check.id} style={styles.checkRow} accessible accessibilityLabel={`${check.label}: ${check.passed ? 'izpolnjeno' : 'ni izpolnjeno'}`}>
          <Icon name={check.passed ? 'check-circle' : 'minus-circle-outline'} size={16} color={check.passed ? colors.leaf : colors.amber} />
          <Text style={[typography.caption, {flex: 1}]}>{check.label}</Text></View>)}
        <Text style={typography.caption}>Preveritve so strojne (struktura poti, dolžina, višine). Pot je bila sestavljena {detail.checkedAt.split('-').reverse().map(Number).join('. ')} iz relacije OSM v{detail.provenance.osm.version}.</Text>
      </Disclosure>
      <Disclosure title="Viri in podatki">
        <Text style={typography.caption}>{detail.provenance.attribution} · {detail.provenance.licence.name}</Text>
        {detail.provenance.elevation && <Text style={typography.caption}>Višine: {detail.provenance.elevation.attribution}</Text>}
        {detail.provenance.municipality && <Text style={typography.caption}>Občina začetka: {detail.provenance.municipality} · statistična regija po Eurostat LAU–NUTS (CC BY 4.0)</Text>}
        {links.map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label} onPress={() => { void open(link.url); }} style={styles.link}>
          <Text style={styles.linkText}>{link.label}</Text><Icon name="open-in-new" size={16} /></Pressable>)}
      </Disclosure>
      <Text style={styles.sourcesNote}>{detail.provenance.attribution}{detail.provenance.elevation ? ` · ${detail.provenance.elevation.attribution}` : ''}</Text>
      {linkError && <InlineStatus kind="error" message="Vira ni mogoče odpreti. Poskusi znova." />}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  hero: {backgroundColor: colors.forest, overflow: 'hidden'},
  fill: {position: 'absolute', left: 0, top: 0, width: '100%', height: '100%'},
  controls: {paddingHorizontal: spacing.lg, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg},
  circle: {minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  pressed: {opacity: 0.8},
  heroText: {paddingBottom: 26, gap: 8},
  tag: {color: colors.onForest, fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', alignSelf: 'flex-start'},
  title: {color: colors.onForest, fontSize: 34, lineHeight: 39, fontWeight: '800', letterSpacing: -1.1},
  region: {flexDirection: 'row', gap: spacing.xs, alignItems: 'center'},
  regionText: {color: colors.onForestMuted, fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1},
  body: {gap: 22, paddingTop: 22},
  chips: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm},
  statusChip: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  statusText: {fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
  hold: {flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  holdText: {...typography.caption, color: colors.amber},
  editorial: {fontSize: 19, lineHeight: 28, color: colors.forest, fontWeight: '500', letterSpacing: -0.3},
  itinerary: {flexDirection: 'row', gap: 12, alignItems: 'center'},
  itineraryText: {...typography.caption, flex: 1, lineHeight: 21},
  kicker: {...typography.overline, color: colors.leaf},
  keyPoints: {gap: 6, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider},
  keyRow: {flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, minHeight: 28, alignItems: 'center'},
  keyLabel: {...typography.body, flex: 1}, keyAlong: {...typography.caption, fontVariant: ['tabular-nums']},
  fine: {...typography.caption, fontSize: 12, lineHeight: 17},
  sources: {gap: spacing.md, marginTop: spacing.xl, paddingTop: spacing.xl, backgroundColor: colors.forestDeep, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero, overflow: 'hidden'},
  sourcesNote: {...typography.caption, fontSize: 11, lineHeight: 16, color: colors.onForestMuted},
  checkRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  link: {minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  linkText: {...typography.caption, color: colors.primary, textDecorationLine: 'underline', flexShrink: 1},
});
