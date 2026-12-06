import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXPERIENCE_LABELS, HIKE_LENGTHS, HIKE_LENGTH_LABELS, HIKING_AREAS, HIKING_AREA_LABELS, HOME_OUTSIDE, HOME_REGIONS,
  HOME_REGION_LABELS, MAX_PREFERRED_AREAS, PACE_LABELS, PACE_NOTE, homeAnswerLabel, homeRoutes, rankHomeRoutes,
  type Experience, type HikerAnswers, type OnboardingStatus, type PacePreset } from '@walkie/shared';
import { Icon, type IconName } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';
import type { QuestionStep } from './HikerProfileProvider';

export const QUESTION_STEPS: readonly QuestionStep[] = ['home', 'areas', 'experience', 'rhythm'];
export const QUESTION_TITLES: Record<QuestionStep, string> = {
  home: 'Kje si doma?', areas: 'Kje najraje hodiš?', experience: 'Koliko izkušenj imaš?', rhythm: 'Tvoj ritem na poti',
};
const QUESTION_LEADS: Record<QuestionStep, string> = {
  home: 'Pokažemo ti poti v bližini. Shranimo le regijo, nikoli tvoje lokacije.',
  areas: `Izberi do ${MAX_PREFERRED_AREAS} območja, ki te kličejo.`,
  experience: 'Tako bolje izberemo predloge in nasvete za pripravo.',
  rhythm: 'Tempo bo privzet za vsak nov načrt. Vedno ga lahko spremeniš.',
};
const EXPERIENCE_ICONS: Record<NonNullable<Experience>, IconName> = {beginner: 'sprout', regular: 'hiking', experienced: 'image-filter-hdr'};
const PACE_ICONS: Record<PacePreset, IconName> = {relaxed: 'tortoise', standard: 'walk', brisk: 'run-fast'};
const LENGTH_ICONS = {short: 'timer-sand', 'half-day': 'weather-sunset-up', 'full-day': 'weather-sunny'} as const;

// ---------- building blocks ----------

function Choice({title, detail, icon, selected, onPress, role = 'radio', disabled = false, compact = false, testID}: {
  title: string; detail?: string; icon?: IconName; selected: boolean; onPress: () => void;
  role?: 'radio' | 'checkbox'; disabled?: boolean; compact?: boolean; testID?: string;
}) {
  return <Pressable testID={testID} accessibilityRole={role} accessibilityLabel={detail ? `${title}, ${detail}` : title}
    accessibilityState={role === 'radio' ? {selected, disabled} : {checked: selected, disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [compact ? styles.chip : styles.choice, selected && styles.choiceSelected, disabled && styles.choiceDisabled, pressed && styles.pressed]}>
    {icon && !compact && <View style={[styles.choiceIcon, selected && styles.choiceIconSelected]}>
      <Icon name={icon} size={22} color={selected ? colors.onForest : colors.primary} /></View>}
    <View style={styles.choiceText}>
      <Text style={[compact ? styles.chipTitle : styles.choiceTitle, selected && styles.selectedTitle]}>{title}</Text>
      {detail && !compact && <Text style={[typography.caption, selected && styles.selectedDetail]}>{detail}</Text>}
    </View>
    {!compact && <Icon name={selected ? 'check-circle' : 'circle-outline'} size={22} color={selected ? colors.leaf : colors.divider} />}
  </Pressable>;
}

function GroupLabel({children}: {children: string}) {
  return <Text accessibilityRole="header" style={styles.groupLabel}>{children}</Text>;
}

// ---------- the four questions (shared by onboarding and Profile edits) ----------

export function QuestionBody({step, answers, onChange}: {step: QuestionStep; answers: HikerAnswers; onChange: (next: HikerAnswers) => void}) {
  const set = (change: Partial<HikerAnswers>) => onChange({...answers, ...change});
  if (step === 'home') return <View style={styles.group}>
    <View style={styles.chips}>
      {HOME_REGIONS.map(region => <Choice key={region} compact title={HOME_REGION_LABELS[region]} selected={answers.homeRegion === region}
        testID={`region-${region}`} onPress={() => set({homeRegion: answers.homeRegion === region ? null : region})} />)}
    </View>
    <Choice icon="earth" title="Živim zunaj Slovenije" detail="Predloge prilagodimo brez regije." testID="region-outside"
      selected={answers.homeRegion === HOME_OUTSIDE} onPress={() => set({homeRegion: answers.homeRegion === HOME_OUTSIDE ? null : HOME_OUTSIDE})} />
    <View style={styles.privacy}><Icon name="shield-check-outline" size={18} color={colors.leaf} />
      <Text style={[typography.caption, styles.flex]}>Regija ni tvoja lokacija in se nikoli ne uporablja za čas ali vreme poti.</Text></View>
  </View>;
  if (step === 'areas') {
    const full = answers.preferredAreas.length >= MAX_PREFERRED_AREAS;
    return <View style={styles.group}>
      <Text accessibilityLiveRegion="polite" style={styles.counter}>Izbrano {answers.preferredAreas.length} / {MAX_PREFERRED_AREAS}</Text>
      {HIKING_AREAS.map(area => {
        const selected = answers.preferredAreas.includes(area);
        return <Choice key={area} role="checkbox" icon="image-filter-hdr-outline" title={HIKING_AREA_LABELS[area].name} detail={HIKING_AREA_LABELS[area].hint}
          testID={`area-${area}`} selected={selected} disabled={!selected && full}
          onPress={() => set({preferredAreas: selected ? answers.preferredAreas.filter(item => item !== area) : [...answers.preferredAreas, area]})} />;
      })}
    </View>;
  }
  if (step === 'experience') return <View style={styles.group}>
    {(['beginner', 'regular', 'experienced'] as const).map(level => <Choice key={level} icon={EXPERIENCE_ICONS[level]}
      title={EXPERIENCE_LABELS[level].name} detail={EXPERIENCE_LABELS[level].detail} testID={`experience-${level}`}
      selected={answers.experience === level} onPress={() => set({experience: answers.experience === level ? null : level})} />)}
  </View>;
  return <View style={styles.group}>
    <GroupLabel>Tempo hoje</GroupLabel>
    {(['relaxed', 'standard', 'brisk'] as const).map(pace => <Choice key={pace} icon={PACE_ICONS[pace]} title={PACE_LABELS[pace].name}
      detail={PACE_LABELS[pace].detail} testID={`pace-${pace}`} selected={answers.pace === pace}
      onPress={() => set({pace: answers.pace === pace ? null : pace})} />)}
    <Text style={typography.caption}>{PACE_NOTE}</Text>
    <GroupLabel>Najljubša dolžina pohoda</GroupLabel>
    <View style={styles.row}>
      {HIKE_LENGTHS.map(length => <View key={length} style={styles.flex}><Choice compact title={`${HIKE_LENGTH_LABELS[length].name}\n${HIKE_LENGTH_LABELS[length].detail}`}
        testID={`length-${length}`} selected={answers.hikeLength === length} onPress={() => set({hikeLength: answers.hikeLength === length ? null : length})} />
        <View style={styles.lengthIcon} pointerEvents="none"><Icon name={LENGTH_ICONS[length]} size={16} color={answers.hikeLength === length ? colors.onForest : colors.leaf} /></View>
      </View>)}
    </View>
  </View>;
}

/** Primary label: an empty answer is a valid answer, so the button never blocks. */
function primaryLabel(step: QuestionStep, answers: HikerAnswers, last: boolean): string {
  const empty = step === 'home' ? answers.homeRegion === null : step === 'areas' ? answers.preferredAreas.length === 0
    : step === 'experience' ? answers.experience === null : answers.pace === null && answers.hikeLength === null;
  if (last) return empty ? 'Končaj brez odgovora' : 'Končaj';
  if (!empty) return 'Naprej';
  return step === 'areas' ? 'Kjerkoli mi je prav' : step === 'home' ? 'Raje ne povem' : 'Preskoči vprašanje';
}

// ---------- flow ----------

export type FlowMode = {kind: 'first-run'} | {kind: 'all'} | {kind: 'single'; step: QuestionStep};
type Screen = 'welcome' | QuestionStep | 'done';

export function OnboardingFlow({mode, initial, displayName, onSave, onClose}: {
  mode: FlowMode; initial: HikerAnswers; displayName?: string | null;
  onSave: (answers: HikerAnswers, status: OnboardingStatus) => void | Promise<void>;
  /** Leaves the flow (after Done, after a single edit, or on close without saving). */
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState<HikerAnswers>(initial);
  const [screen, setScreen] = useState<Screen>(mode.kind === 'first-run' ? 'welcome' : mode.kind === 'single' ? mode.step : 'home');
  const fade = useRef(new Animated.Value(1)).current;
  const scroll = useRef<ScrollViewInstance>(null);
  const saving = useRef(false);
  useEffect(() => {
    scroll.current?.scrollTo({y: 0, animated: false});
    fade.setValue(0);
    Animated.timing(fade, {toValue: 1, duration: 260, useNativeDriver: true}).start();
    if (screen !== 'welcome' && screen !== 'done') {
      AccessibilityInfo.announceForAccessibility(mode.kind === 'single' ? QUESTION_TITLES[screen]
        : `Vprašanje ${QUESTION_STEPS.indexOf(screen) + 1} od ${QUESTION_STEPS.length}. ${QUESTION_TITLES[screen]}`);
    }
  }, [screen]);

  async function persist(status: OnboardingStatus, next: Screen | 'close') {
    if (saving.current) return;
    saving.current = true;
    try {await onSave(answers, status);} finally {saving.current = false;}
    if (next === 'close') onClose(); else setScreen(next);
  }
  const skip = () => void persist('skipped', 'close');

  if (screen === 'welcome') return <Hero insets={insets}>
    <View style={styles.heroArt} accessible={false}>
      <View style={[styles.bubble, styles.bubbleLarge]}><Icon name="terrain" size={64} color={colors.onForest} /></View>
      <View style={[styles.bubble, styles.bubbleSmall, {left: '18%', top: 6}]}><Icon name="pine-tree" size={26} color={colors.onForest} /></View>
      <View style={[styles.bubble, styles.bubbleSmall, {right: '18%', top: 30}]}><Icon name="weather-sunny" size={26} color={colors.onForest} /></View>
    </View>
    <Text style={styles.heroOverline}>DOBRODOŠEL V WALKIE</Text>
    <Text accessibilityRole="header" style={styles.heroTitle}>{displayName ? `Živjo, ${displayName.trim().split(/\s+/)[0]}!` : 'Živjo, pohodnik!'}</Text>
    <Text style={styles.heroBody}>Štiri kratka vprašanja in Walkie bo hodil v tvojem ritmu.</Text>
    <View style={styles.perks}>
      {([['star-four-points-outline', 'Predlogi poti po tvoji meri'], ['walk', 'Tvoj tempo v vsakem načrtu'], ['hiking', 'Priprava, prilagojena izkušnjam']] as const)
        .map(([icon, text]) => <View key={text} style={styles.perk}><Icon name={icon} size={20} color={colors.mint} /><Text style={styles.perkText}>{text}</Text></View>)}
    </View>
    <View style={styles.flex} />
    <HeroButton title="Začniva" onPress={() => setScreen('home')} />
    <Pressable accessibilityRole="button" accessibilityLabel="Preskoči za zdaj" onPress={skip} style={styles.heroGhost}>
      <Text style={styles.heroGhostText}>Preskoči za zdaj</Text></Pressable>
    <Text style={styles.heroFine}>Traja približno pol minute. Odgovore lahko kadarkoli spremeniš v Profilu.</Text>
  </Hero>;

  if (screen === 'done') return <DoneScreen answers={answers} insets={insets} onClose={onClose} />;

  const step = screen;
  const index = QUESTION_STEPS.indexOf(step);
  const single = mode.kind === 'single';
  const last = single || index === QUESTION_STEPS.length - 1;
  function next() {
    if (single) {void persist('completed', 'close'); return;}
    if (last) {void persist('completed', 'done'); return;}
    setScreen(QUESTION_STEPS[index + 1]!);
  }
  function back() {
    if (index > 0 && !single) setScreen(QUESTION_STEPS[index - 1]!);
    else if (mode.kind === 'first-run') setScreen('welcome');
    else onClose();
  }
  return <View style={[styles.root, {paddingTop: insets.top}]} testID={`onboarding-${step}`}>
    <View style={styles.topBar}>
      <Pressable accessibilityRole="button" accessibilityLabel={single || (index === 0 && mode.kind === 'all') ? 'Prekliči' : 'Nazaj'}
        onPress={back} style={styles.iconButton}><Icon name={single || (index === 0 && mode.kind === 'all') ? 'close' : 'chevron-left'} size={26} /></Pressable>
      {!single ? <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel={`Vprašanje ${index + 1} od ${QUESTION_STEPS.length}`}>
        {QUESTION_STEPS.map((item, i) => <View key={item} style={[styles.progressSegment, i <= index && styles.progressDone]} />)}
      </View> : <View style={styles.flex} />}
      {mode.kind === 'first-run' ? <Pressable accessibilityRole="button" accessibilityLabel="Preskoči vse" onPress={skip} style={styles.textButton}>
        <Text style={styles.textButtonLabel}>Preskoči</Text></Pressable>
        : mode.kind === 'all' ? <Pressable accessibilityRole="button" accessibilityLabel="Zapri brez shranjevanja" onPress={onClose} style={styles.textButton}>
          <Text style={styles.textButtonLabel}>Zapri</Text></Pressable> : <View style={styles.textButton} />}
    </View>
    <ScrollView ref={scroll} contentContainerStyle={styles.questionScroll} keyboardShouldPersistTaps="handled">
      <Animated.View style={{opacity: fade, transform: [{translateY: fade.interpolate({inputRange: [0, 1], outputRange: [12, 0]})}]}}>
        {!single && <Text style={styles.overline}>{index + 1} / {QUESTION_STEPS.length}</Text>}
        <Text accessibilityRole="header" style={styles.title}>{QUESTION_TITLES[step]}</Text>
        <Text style={styles.lead}>{QUESTION_LEADS[step]}</Text>
        <QuestionBody step={step} answers={answers} onChange={setAnswers} />
      </Animated.View>
    </ScrollView>
    <View style={[styles.bottomBar, {paddingBottom: Math.max(insets.bottom, spacing.lg)}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={single ? 'Shrani' : primaryLabel(step, answers, last)} onPress={next}
        testID="onboarding-primary" style={({pressed}) => [styles.primary, elevation.card, pressed && styles.pressed]}>
        <Text style={styles.primaryText}>{single ? 'Shrani' : primaryLabel(step, answers, last)}</Text>
        {!single && !last && <Icon name="arrow-right" size={20} color={colors.onForest} />}
      </Pressable>
    </View>
  </View>;
}

function Hero({children, insets}: {children: ReactNode; insets: {top: number; bottom: number}}) {
  const {height} = useWindowDimensions();
  return <ScrollView style={styles.heroRoot} contentContainerStyle={[styles.heroContent, {minHeight: height, paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl}]}>
    <View style={[styles.glow, {top: -120, right: -90}]} /><View style={[styles.glow, styles.glowSmall, {top: 260, left: -110}]} />
    {children}
  </ScrollView>;
}
function HeroButton({title, onPress}: {title: string; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({pressed}) => [styles.heroButton, elevation.floating, pressed && styles.pressed]}>
    <Text style={styles.heroButtonText}>{title}</Text><Icon name="arrow-right" size={20} color={colors.forest} />
  </Pressable>;
}

function DoneScreen({answers, insets, onClose}: {answers: HikerAnswers; insets: {top: number; bottom: number}; onClose: () => void}) {
  const top = useMemo(() => rankHomeRoutes(homeRoutes, answers).slice(0, 3), [answers]);
  const summary = [homeAnswerLabel(answers.homeRegion), ...answers.preferredAreas.map(area => HIKING_AREA_LABELS[area].name),
    answers.experience && EXPERIENCE_LABELS[answers.experience].name, answers.pace && `Tempo: ${PACE_LABELS[answers.pace].name.toLocaleLowerCase('sl-SI')}`,
    answers.hikeLength && HIKE_LENGTH_LABELS[answers.hikeLength].name].filter((item): item is string => Boolean(item));
  return <Hero insets={insets}>
    <View testID="onboarding-done" style={styles.doneBadge}><Icon name="check-decagram" size={44} color={colors.forest} /></View>
    <Text accessibilityRole="header" style={styles.heroTitle}>Walkie je zdaj tvoj.</Text>
    <Text style={styles.heroBody}>{summary.length ? 'Predlogi in novi načrti sledijo tvojim izbiram.' : 'Brez skrbi — predloge lahko prilagodiš kadarkoli.'}</Text>
    {summary.length > 0 && <View style={styles.summary}>{summary.map(item => <View key={item} style={styles.summaryChip}><Text style={styles.summaryText}>{item}</Text></View>)}</View>}
    <Text style={styles.heroOverline}>TVOJI PREDLOGI</Text>
    <View style={styles.doneList}>{top.map(({route, reasons}) => <View key={route.id} accessible style={styles.doneCard}
      accessibilityLabel={`${route.name}, ${route.region}. ${reasons[0]?.label ?? 'Izbor urednikov'}`}>
      <View style={styles.doneCardIcon}><Icon name="terrain" size={20} color={colors.onForest} /></View>
      <View style={styles.flex}><Text style={styles.doneCardTitle}>{route.name}</Text>
        <Text style={styles.doneCardDetail}>{route.region} · {reasons[0]?.label ?? 'Izbor urednikov'}</Text></View>
    </View>)}</View>
    <View style={styles.flex} />
    <HeroButton title="Odpri Walkie" onPress={onClose} />
    <Text style={styles.heroFine}>Odgovore lahko kadarkoli spremeniš v Profilu.</Text>
  </Hero>;
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  root: {flex: 1, backgroundColor: colors.canvas},
  pressed: {opacity: 0.82, transform: [{scale: 0.99}]},
  topBar: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, minHeight: 56},
  iconButton: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center'},
  textButton: {minWidth: 72, minHeight: 48, alignItems: 'flex-end', justifyContent: 'center', paddingRight: spacing.sm},
  textButtonLabel: {fontSize: 15, fontWeight: '700', color: colors.primary},
  progress: {flex: 1, flexDirection: 'row', gap: 6},
  progressSegment: {flex: 1, height: 6, borderRadius: radii.pill, backgroundColor: colors.divider},
  progressDone: {backgroundColor: colors.leaf},
  questionScroll: {paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxl},
  overline: {...typography.overline, color: colors.leaf, marginBottom: spacing.xs},
  title: {fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, color: colors.forest},
  lead: {...typography.body, color: colors.muted, marginTop: spacing.sm, marginBottom: spacing.xl},
  group: {gap: spacing.md},
  groupLabel: {...typography.heading, marginTop: spacing.sm},
  counter: {...typography.caption, fontWeight: '700', color: colors.primary},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  row: {flexDirection: 'row', gap: spacing.sm},
  choice: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, padding: spacing.md, borderRadius: radii.card,
    backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.divider},
  chip: {minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill,
    backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.divider},
  choiceSelected: {backgroundColor: colors.forest, borderColor: colors.forest},
  choiceDisabled: {opacity: 0.45},
  choiceIcon: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft},
  choiceIconSelected: {backgroundColor: 'rgba(255,255,255,0.16)'},
  choiceText: {flexShrink: 1, flexGrow: 1, gap: 2},
  choiceTitle: {fontSize: 16, lineHeight: 21, fontWeight: '700', color: colors.forest},
  chipTitle: {fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.forest, textAlign: 'center'},
  selectedTitle: {color: colors.onForest},
  selectedDetail: {color: colors.onForestMuted},
  lengthIcon: {position: 'absolute', top: 6, right: 10},
  privacy: {flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', padding: spacing.md, borderRadius: radii.control, backgroundColor: colors.soft},
  bottomBar: {paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.canvas,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.divider},
  primary: {minHeight: 56, borderRadius: radii.pill, backgroundColor: colors.forest, flexDirection: 'row', gap: spacing.sm,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl},
  primaryText: {fontSize: 17, fontWeight: '800', color: colors.onForest},
  heroRoot: {flex: 1, backgroundColor: colors.forest},
  heroContent: {paddingHorizontal: spacing.xl, gap: spacing.md, overflow: 'hidden'},
  glow: {position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(63,143,85,0.35)'},
  glowSmall: {width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(220,235,215,0.10)'},
  heroArt: {height: 170, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm},
  bubble: {alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  bubbleLarge: {width: 132, height: 132, borderRadius: 66},
  bubbleSmall: {position: 'absolute', width: 54, height: 54, borderRadius: 27},
  heroOverline: {...typography.overline, color: colors.mint, marginTop: spacing.sm},
  heroTitle: {fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -1, color: colors.onForest},
  heroBody: {fontSize: 17, lineHeight: 25, color: colors.onForestMuted},
  perks: {gap: spacing.md, marginTop: spacing.md},
  perk: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  perkText: {fontSize: 16, lineHeight: 22, color: colors.onForest, fontWeight: '600', flexShrink: 1},
  heroButton: {minHeight: 58, borderRadius: radii.pill, backgroundColor: colors.onForest, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: spacing.sm, marginTop: spacing.xl},
  heroButtonText: {fontSize: 17, fontWeight: '800', color: colors.forest},
  heroGhost: {minHeight: 48, alignItems: 'center', justifyContent: 'center'},
  heroGhostText: {fontSize: 16, fontWeight: '700', color: colors.onForest},
  heroFine: {fontSize: 13, lineHeight: 18, color: colors.onForestMuted, textAlign: 'center'},
  doneBadge: {width: 84, height: 84, borderRadius: 42, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xl},
  summary: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  summaryChip: {paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radii.pill, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  summaryText: {fontSize: 13, fontWeight: '700', color: colors.onForest},
  doneList: {gap: spacing.sm},
  doneCard: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.card, backgroundColor: 'rgba(255,255,255,0.10)'},
  doneCardIcon: {width: 40, height: 40, borderRadius: 20, backgroundColor: colors.leaf, alignItems: 'center', justifyContent: 'center'},
  doneCardTitle: {fontSize: 16, fontWeight: '800', color: colors.onForest},
  doneCardDetail: {fontSize: 13, lineHeight: 18, color: colors.onForestMuted},
});
