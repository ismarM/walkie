import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type PoiCategory, type RoutePoi } from '@walkie/shared';
import { Badge, Button, Icon, IconChip, InlineStatus, type IconName } from './ui';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { createStrings, poiCategoryLabels, stopStrings as t, strings } from '../strings';
import { MAX_ROUTE_POINTS, pointRole } from '../route-draft';
import { SNAP_WARNING_METERS, insertionOptions, type InsertionOption, type RouteDelta } from '../route-stops';
import type { RouteDraftSession } from '../use-route-draft';

// F4 presentation only: discovery states, candidates, proposal (accept/discard) and undo.
// All decisions (insertion, delta, offsets, stops) live in route-stops / useRouteDraft.
export const poiIcons: Record<PoiCategory, IconName> = {
  mountain_hut: 'home-roof', wilderness_hut: 'tent', shelter: 'home-outline', viewpoint: 'binoculars',
  drinking_water: 'water-outline', spring: 'water', bench: 'bench', picnic_site: 'table-picnic',
};
const meters = (value: number) => value >= 1000 ? formatHikingDistance(value) : `${formatSlovenianNumber(Math.round(value))} m`;
const time = (iso: string) => new Intl.DateTimeFormat('sl-SI', {hour: '2-digit', minute: '2-digit'}).format(new Date(iso));
const signed = (value: number, format: (abs: number) => string) => `${value < 0 ? '−' : '+'}${format(Math.abs(value))}`;
/** Each failure reason has its own wording; none of them can read as "no results". */
export function unavailableMessage(reason: string | null) {
  return reason === 'too_long' ? t.tooLong : reason === 'timeout' ? t.overloaded : reason === 'invalid_response' ? t.invalidProvider
    : reason === 'too_many_results' ? t.tooMany : t.unavailable;
}
export function pointName(index: number, count: number) {
  const role = pointRole(index, count);
  return role === 'start' ? createStrings.start : role === 'end' ? createStrings.end : createStrings.via(index);
}

export function RouteStopsPanel({session}: {session: RouteDraftSession}) {
  const {discovery, proposal, undo, result, draft} = session;
  if (!result) return session.discoveryOutdated ? <InlineStatus message={t.routeChanged} /> : null;
  const full = draft.points.length >= MAX_ROUTE_POINTS;
  const inPlan = new Set(draft.stops.flatMap(stop => stop.poi && draft.points.some(point => point.id === stop.pointId) ? [stop.poi.id] : []));
  const busy = proposal?.kind === 'loading';

  function add(poi: RoutePoi, retrievedAt: string) {
    const options = insertionOptions(draft, poi);
    if (!options.length) return;
    const go = (option: InsertionOption) => void session.propose(poi, retrievedAt, option.insertAt);
    const choose = () => {
      if (options.length === 1) { go(options[0]!); return; }
      Alert.alert(t.chooseTitle, t.chooseBody, [
        ...options.map(option => ({text: t.after(pointName(option.afterIndex, draft.points.length)), onPress: () => go(option)})),
        {text: t.cancelShort, style: 'cancel' as const},
      ]);
    };
    if (poi.locationKind === 'area_centre') {
      Alert.alert(t.areaTitle, t.areaBody, [{text: t.cancelShort, style: 'cancel'}, {text: t.continue, onPress: choose}]);
    } else choose();
  }

  return <View style={styles.stack}>
    {undo && !proposal && <View style={[styles.card, styles.undoCard, elevation.card]}>
      <InlineStatus icon="check-circle-outline" message={t.accepted(undo.label)} />
      <Button title={t.undo} variant="secondary" icon="undo-variant" onPress={session.undoAccept} />
    </View>}
    {proposal && <ProposalCard session={session} />}

    <View style={[styles.card, elevation.card]}>
      <View style={styles.headingRow}>
        <IconChip name="map-search-outline" size={36} />
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={typography.heading}>{t.heading}</Text>
          <Text style={typography.caption}>{t.intro}</Text>
        </View>
      </View>
      {session.discoveryOutdated && !discovery && <InlineStatus message={t.routeChanged} />}
      {!discovery && <OptionalToggle session={session} />}
      {!discovery && <Button title={t.find} icon="map-marker-star-outline" disabled={busy} onPress={() => void session.discover(session.includeOptional)} />}
      {discovery?.kind === 'loading' && <>
        <InlineStatus kind="loading" label={t.searching} message={t.searching} />
        <Button title={t.cancel} variant="secondary" icon="close-circle-outline" onPress={session.cancelDiscovery} />
      </>}
      {discovery?.kind === 'error' && <>
        <InlineStatus kind="error" message={discovery.message} />
        <Button title={createStrings.retry} variant="secondary" icon="refresh" onPress={() => { session.cancelDiscovery(); void session.discover(discovery.includeOptional); }} />
      </>}
      {discovery?.kind === 'done' && (() => {
        const {response} = discovery;
        const items = session.candidates;
        return <>
          {response.status === 'unavailable' ? <InlineStatus kind="error" message={unavailableMessage(response.reason)} />
            : <Text accessibilityLiveRegion="polite" style={styles.summary}>{session.discoveryRetained ? t.previouslyFound(items.length) : items.length ? t.found(items.length) : t.empty}</Text>}
          {session.discoveryRetained && <InlineStatus message={t.retainedCandidates} />}
          {response.status === 'partial' && <InlineStatus kind="error" message={response.reason === 'too_many_results' ? t.tooMany
            : `${t.partial(meters(response.coverage.coveredMeters), meters(response.coverage.totalMeters))} ${t.partialReason[response.reason ?? ''] ?? ''}`.trim()} />}
          {response.status !== 'unavailable' && <Text style={typography.caption}>{t.retrieved(time(response.retrievedAt))}</Text>}
          {full && items.length > 0 && <InlineStatus message={t.full} />}
          {items.map(poi => <PoiRow key={poi.id} poi={poi} inPlan={inPlan.has(poi.id)} disabled={full || busy || inPlan.has(poi.id)}
            onAdd={() => add(poi, response.retrievedAt)} />)}
          <Button title={t.refresh} variant="ghost" icon="refresh" disabled={busy} onPress={() => { session.cancelDiscovery(); void session.discover(discovery.includeOptional); }} />
        </>;
      })()}
      <Text style={styles.disclaimer}>{t.disclaimer}</Text>
    </View>
  </View>;
}

function OptionalToggle({session}: {session: RouteDraftSession}) {
  const on = session.includeOptional;
  return <Pressable accessibilityRole="switch" accessibilityState={{checked: on}} accessibilityLabel={t.includeOptional}
    onPress={() => session.setIncludeOptional(!on)} style={({pressed}) => [styles.toggle, pressed && styles.pressed]}>
    <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={colors.primary} />
    <Text style={[typography.caption, styles.flex]}>{t.includeOptional}</Text>
  </Pressable>;
}

function PoiRow({poi, inPlan, disabled, onAdd}: {poi: RoutePoi; inPlan: boolean; disabled: boolean; onAdd: () => void}) {
  const name = poi.name ?? t.unnamed;
  const note = poi.category === 'mountain_hut' || poi.category === 'wilderness_hut' ? t.hutNote
    : poi.category === 'drinking_water' || poi.category === 'spring' ? t.waterNote : null;
  return <View style={styles.poiRow}>
    <IconChip name={poiIcons[poi.category]} tone={note === t.waterNote ? 'neutral' : 'green'} size={38} />
    <View style={styles.flex}>
      <Text style={[styles.poiName, !poi.name && styles.unnamed]}>{name}</Text>
      <Text style={typography.caption}>
        {poiCategoryLabels[poi.category]}{poi.elevationMeters !== undefined ? ` · ${formatSlovenianNumber(poi.elevationMeters)} m` : ''}
      </Text>
      <Text style={typography.caption}>{t.fromRoute(meters(poi.distanceFromRouteMeters))} · {poi.locationKind === 'node' ? t.node : t.areaCentre}</Text>
      {note && <Text style={styles.note}>{note}</Text>}
      {inPlan ? <Badge label={t.inPlan} icon="check" />
        : <Pressable accessibilityRole="button" accessibilityLabel={t.addLabel(name)} accessibilityState={{disabled}} disabled={disabled}
          onPress={onAdd} style={({pressed}) => [styles.add, disabled && styles.addDisabled, pressed && styles.pressed]}>
          <Icon name="plus" size={18} color={disabled ? colors.disabledText : colors.primary} />
          <Text style={[styles.addText, disabled && {color: colors.disabledText}]}>{t.add}</Text>
        </Pressable>}
    </View>
  </View>;
}

function ProposalCard({session}: {session: RouteDraftSession}) {
  const proposal = session.proposal!;
  const name = proposal.poi.name ?? poiCategoryLabels[proposal.poi.category];
  return <View style={[styles.card, styles.proposal, elevation.card]} accessibilityLiveRegion="polite">
    <Text accessibilityRole="header" style={typography.heading}>{t.proposalHeading}</Text>
    <Text style={styles.poiName}>{name}</Text>
    {proposal.kind === 'loading' && <>
      <View style={styles.headingRow}><ActivityIndicator color={colors.primary} /><Text style={typography.body}>{t.proposing}</Text></View>
      <Button title={t.cancelProposal} variant="secondary" icon="close-circle-outline" onPress={session.discardProposal} />
    </>}
    {proposal.kind === 'error' && <>
      <InlineStatus kind="error" message={proposal.message} />
      <Button title={createStrings.retry} variant="secondary" icon="refresh"
        onPress={() => void session.propose(proposal.poi, proposal.retrievedAt, proposal.insertAt)} />
      <Button title={t.discard} variant="ghost" icon="close" onPress={session.discardProposal} />
    </>}
    {proposal.kind === 'ready' && <>
      <DeltaRow delta={proposal.delta} />
      <Text style={typography.caption}>
        {t.newTotals}: {formatHikingDistance(proposal.calculated.plan.route.distanceMeters)} · ~ {formatHikingDuration(proposal.calculated.plan.route.durationSeconds)}
        {proposal.calculated.plan.route.elevationGainMeters == null ? '' : ` · ↑ ${formatSlovenianNumber(proposal.calculated.plan.route.elevationGainMeters)} m`}
      </Text>
      {proposal.snapOffsetMeters == null ? <Text style={typography.caption}>{t.snapUnknown}</Text>
        : proposal.snapOffsetMeters > SNAP_WARNING_METERS ? <InlineStatus kind="error" message={t.snapFar(meters(proposal.snapOffsetMeters))} />
        : <Text style={typography.caption}>{t.snap(meters(proposal.snapOffsetMeters))}</Text>}
      <Text style={typography.caption}>{t.proposalNote}</Text>
      <View style={styles.actions}>
        <View style={styles.flex}><Button title={t.discard} variant="secondary" icon="close" onPress={session.discardProposal} /></View>
        <View style={styles.flex}><Button title={t.accept} icon="check" onPress={session.acceptProposal} /></View>
      </View>
    </>}
  </View>;
}

function DeltaRow({delta}: {delta: RouteDelta}) {
  return <View style={styles.deltaRow} accessibilityLabel={t.delta}>
    <Delta label={strings.distance} value={signed(delta.distanceMeters, formatHikingDistance)} />
    <Delta label={strings.providerDuration} value={signed(delta.durationSeconds, formatHikingDuration)} />
    <Delta label={strings.elevation} value={delta.ascentMeters == null ? '—' : `↑ ${signed(delta.ascentMeters, v => `${formatSlovenianNumber(v)} m`)}`} />
  </View>;
}
function Delta({label, value}: {label: string; value: string}) {
  return <View style={styles.delta}><Text style={styles.deltaLabel}>{label}</Text><Text style={styles.deltaValue}>{value}</Text></View>;
}

/** Break stepper for an intermediate point (D7: any via point can carry a break). */
export function BreakStepper({label, minutes, onChange}: {label: string; minutes: number; onChange: (value: number) => void}) {
  return <View style={styles.stepper}>
    <Icon name="coffee-outline" size={16} color={colors.muted} />
    <Text style={styles.stepperLabel}>{t.breakLabel}</Text>
    <StepButton icon="minus" label={t.breakLess(label)} disabled={minutes <= 0} onPress={() => onChange(minutes - 5)} />
    <Text style={styles.stepperValue} accessibilityLabel={`${t.breakLabel}: ${t.minutes(minutes)}`}>{t.minutes(minutes)}</Text>
    <StepButton icon="plus" label={t.breakMore(label)} disabled={minutes >= 240} onPress={() => onChange(minutes + 5)} />
  </View>;
}
function StepButton({icon, label, disabled, onPress}: {icon: 'minus' | 'plus'; label: string; disabled: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    hitSlop={6} style={({pressed}) => [styles.step, disabled && styles.addDisabled, pressed && styles.pressed]}>
    <Icon name={icon} size={16} color={disabled ? colors.disabledText : colors.primary} />
  </Pressable>;
}

const styles = StyleSheet.create({
  stack: {gap: spacing.lg},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.sm},
  undoCard: {borderWidth: 1, borderColor: colors.mint},
  proposal: {borderWidth: 2, borderColor: colors.leaf},
  headingRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  flex: {flex: 1, gap: 2},
  summary: {...typography.heading, fontSize: 15},
  disclaimer: {...typography.caption, fontStyle: 'italic'},
  toggle: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44},
  poiRow: {flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider},
  poiName: {...typography.heading, fontSize: 15, lineHeight: 20},
  unnamed: {fontStyle: 'italic', color: colors.muted},
  note: {...typography.caption, color: colors.amber},
  add: {alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, minHeight: 40,
    paddingHorizontal: spacing.md, borderRadius: 20, backgroundColor: colors.soft},
  addDisabled: {opacity: 0.45},
  addText: {fontSize: 14, fontWeight: '700', color: colors.primary},
  actions: {flexDirection: 'row', gap: spacing.sm},
  deltaRow: {flexDirection: 'row', gap: spacing.sm},
  delta: {flex: 1, gap: 2, padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.soft},
  deltaLabel: {...typography.overline, fontSize: 10},
  deltaValue: {...typography.metric, fontSize: 16},
  stepper: {flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4},
  stepperLabel: {...typography.caption, marginRight: 2},
  stepperValue: {...typography.caption, fontWeight: '700', color: colors.forest, minWidth: 48, textAlign: 'center', fontVariant: ['tabular-nums']},
  step: {width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft},
  pressed: {opacity: 0.75},
});
