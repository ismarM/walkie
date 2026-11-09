import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PreparationPreferencesSchema, formatSlovenianNumber, formatHikingDistance, formatHikingDuration, hikingTimeAdvice, type HikePlanRequest, type PreparationNoticeCode, type PreparationPreferences } from '@walkie/shared';
import { requestPreparation } from './api';
import { PreparationClientError, type PreparationResult } from './preparation-api';
import { createRequestVersion } from './planning';

// Correlation only: session-local sequence, with no device/user identifiers.
let requestSequence = 0;
const safety = 'Priprava, ustvarjena z UI, je lahko napačna ali nepopolna in ni strokovno priporočilo za varnost v gorah. Pred odhodom preverite uradno vremensko napoved, stanje poti in lokalna navodila.';
const difference = 'Podatki za pripravo z UI so bili pridobljeni znova in se lahko razlikujejo od prikazanega načrta.';
const noticeText: Record<Exclude<PreparationNoticeCode, 'POIS_TRUNCATED'>, string> = {
  WEATHER_UNAVAILABLE: 'Vremenska napoved ni na voljo; vremensko prilagojenih predlogov ni.',
  POIS_UNAVAILABLE: 'Podatki o točkah ob poti niso na voljo.',
  NO_POIS_FOUND: 'V bližini poti ni bilo najdenih točk za pripravo.',
  ELEVATION_UNAVAILABLE: 'Podatek o višinskem vzponu ni na voljo.',
};
const experiences: {value: PreparationPreferences['experience']; label: string}[] = [
  {value: null, label: 'Brez izbire'}, {value: 'beginner', label: 'Začetnik'},
  {value: 'regular', label: 'Redni pohodnik'}, {value: 'experienced', label: 'Izkušen pohodnik'},
];
const poiTypes = {mountain_hut: 'planinska koča', drinking_water: 'pitna voda', shelter: 'zavetje', viewpoint: 'razgledna točka'};
function Section({title, children, warning = false}: {title: string; children: ReactNode; warning?: boolean}) {
  return <View style={[styles.section, warning && styles.warning]}><Text accessibilityRole="header" style={styles.heading}>{title}</Text>{children}</View>;
}
function TextList({title, items, warning = false}: {title: string; items: string[]; warning?: boolean}) {
  return items.length > 0 ? <Section title={title} warning={warning}>{items.map((item, index) => <Text style={styles.text} key={index}>• {item}</Text>)}</Section> : null;
}
function PreparationContent({result}: {result: PreparationResult}) {
  const {context, source, noticeCodes} = result;
  const suggestions = result.dto.suggestions;
  const [details, setDetails] = useState(false);
  const number = formatSlovenianNumber;
  return <View style={styles.sections}>
    <View style={styles.provenance}>
      <Text accessibilityRole="header" style={styles.heading}>{source === 'mock' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI'}</Text>
      <Text style={styles.text}>{source === 'mock'
        ? 'Demonstracijski podatki — odgovor ni bil ustvarjen z resničnim modelom UI.'
        : 'Vir predlogov: Mistral. To so predlogi, ustvarjeni z UI, in niso preverjena varnostna navodila.'}</Text>
    </View>
    <Section title="Povzetek"><Text style={styles.text}>{suggestions.summary}</Text></Section>
    <Section title="Priporočena oprema">{suggestions.equipment.map((entry, index) => <View key={index} style={styles.item}>
      <Text style={styles.itemTitle}>{entry.item}</Text><Text style={styles.text}>{entry.reason}</Text>
    </View>)}</Section>
    <TextList title="Nasveti za pripravo" items={suggestions.tips} />
    <TextList title="Vreme — predlogi UI" items={suggestions.weatherConsiderations} />
    {suggestions.poiSuggestions.length > 0 && <Section title="Postanki ob poti — predlogi UI">{suggestions.poiSuggestions.map(entry => {
      const poi = context.pointsOfInterest.items.find(item => item.id === entry.poiId)!;
      return <View key={entry.poiId} style={styles.item}><Text style={styles.itemTitle}>{poi.name} ({poiTypes[poi.type]})</Text><Text style={styles.text}>{entry.suggestion}</Text></View>;
    })}</Section>}
    <TextList title="Opozorila UI" items={suggestions.warnings} warning />
    <TextList title="Omejitve predlogov UI" items={suggestions.limitations} />
    <View style={styles.facts}>
      <Text accessibilityRole="header" style={styles.heading}>Podatki za pripravo</Text>
      <Text style={styles.caption}>{difference}</Text>
      <Text style={styles.text}>Datum pohoda: {context.hike.date.split('-').reverse().map(part => String(Number(part))).join('. ')}.</Text>
      <View style={styles.stats}>
        <View style={styles.stat}><Text style={styles.caption}>Razdalja</Text><Text style={styles.statValue}>{formatHikingDistance(context.route.distanceMeters)}</Text></View>
        <View style={styles.stat}><Text style={styles.caption}>Predvidena hoja</Text><Text style={styles.statValue}>{formatHikingDuration(context.route.durationSeconds)}</Text></View>
        <View style={styles.stat}><Text style={styles.caption}>Vzpon</Text><Text style={styles.statValue}>{context.route.elevationGainMeters === null ? 'Ni na voljo' : `${number(context.route.elevationGainMeters)} m`}</Text></View>
      </View>
      <View style={styles.item}>
        <Text style={styles.itemTitle}>Čas za pohod — primerjava podatkov</Text>
        <Text style={styles.text}>{hikingTimeAdvice(context.route.durationSeconds, context.preferences.availableMinutes)}</Text>
      </View>
      {context.weather.status === 'available' && <View style={styles.item}>
        <Text style={styles.itemTitle}>Vremenska napoved — dnevne najvišje vrednosti</Text>
        <Text style={styles.caption}>Najvišje vrednosti med napovedmi za izbrana mesta na poti:</Text>
        <Text style={styles.text}>Temperatura {number(Math.max(...context.weather.samples.map(sample => sample.temperatureC)), 1)} °C · verjetnost padavin {number(Math.max(...context.weather.samples.map(sample => sample.precipitationProbability)))} % · veter {number(Math.max(...context.weather.samples.map(sample => sample.windSpeedKmh)))} km/h</Text>
      </View>}
      {noticeCodes.map(code => <Text key={code} style={styles.caption}>{code === 'POIS_TRUNCATED'
        ? `Priprava z UI upošteva 10 od ${number(context.pointsOfInterest.items.length + context.pointsOfInterest.omittedCount)} razpoložljivih točk.` : noticeText[code]}</Text>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Podrobnosti podatkov" accessibilityState={{expanded: details}}
        onPress={() => setDetails(value => !value)} style={styles.detailsButton}>
        <Text style={styles.itemTitle}>{details ? 'Skrij podrobnosti podatkov −' : 'Podrobnosti podatkov +'}</Text>
      </Pressable>
      {details && <View style={styles.details}>
        <Text style={styles.itemTitle}>Izhodišče in cilj</Text>
        <Text style={styles.text}>Izhodišče: {number(context.hike.start.latitude, 4)}; {number(context.hike.start.longitude, 4)}</Text>
        <Text style={styles.text}>Cilj: {number(context.hike.end.latitude, 4)}; {number(context.hike.end.longitude, 4)}</Text>
        {context.weather.samples.map((sample, index) => <View style={styles.item} key={index}>
          <Text style={styles.itemTitle}>Napoved {number(index + 1)} · {number(sample.latitude, 4)}; {number(sample.longitude, 4)}</Text>
          <Text style={styles.text}>Dnevne najvišje vrednosti: temperatura {number(sample.temperatureC, 1)} °C; verjetnost padavin {number(sample.precipitationProbability)} %; veter {number(sample.windSpeedKmh)} km/h</Text>
        </View>)}
        {context.pointsOfInterest.items.length > 0 && <Text style={styles.itemTitle}>Točke, upoštevane pri pripravi</Text>}
        {context.pointsOfInterest.items.map(poi => <Text style={styles.text} key={poi.id}>{poi.name} · {poiTypes[poi.type]}</Text>)}
      </View>}
      <Text style={styles.caption}>Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.</Text>
      <Text style={styles.caption}>Podatki o točkah ne potrjujejo dostopa, odpiralnega časa, varnosti vode ali razpoložljivosti zavetja.</Text>
    </View>
  </View>;
}

type State = {status: 'idle' | 'loading'} | {status: 'success'; result: PreparationResult} | {status: 'error'; message: string};
// App keys this boundary by plan revision: even an equal-input replan unmounts it.
export function PreparationPanel({hike}: {hike: HikePlanRequest | null}) {
  const [experience, setExperience] = useState<PreparationPreferences['experience']>(null);
  const [minutes, setMinutes] = useState('');
  const [state, setState] = useState<State>({status: 'idle'});
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const version = useRef(createRequestVersion()).current;
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const preferences = PreparationPreferencesSchema.safeParse({experience,
    availableMinutes: minutes.trim() === '' ? null : /^\d+$/.test(minutes) ? Number(minutes) : NaN});
  const remaining = Math.max(0, Math.ceil((retryUntil - now) / 1000));
  useEffect(() => () => { version.next(); controller.current?.abort(); }, [version]);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setInterval(() => {
      const time = Date.now(); setNow(time);
      if (time >= retryUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);
  function invalidate() {
    version.next(); controller.current?.abort(); pending.current = false; setState({status: 'idle'});
  }
  async function prepare() {
    if (!hike || !preferences.success || pending.current || Date.now() < retryUntil) return;
    const current = version.next();
    const requestId = `preparation_${++requestSequence}`;
    const abort = new AbortController(); controller.current = abort;
    pending.current = true; setState({status: 'loading'});
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PreparationClientError('Povezava za pripravo ni nastavljena. Znova zaženite aplikacijo ali se obrnite na skrbnika.');
      const result = await requestPreparation(url, {schemaVersion: 1, requestId, hike, preferences: preferences.data}, abort.signal);
      if (version.isCurrent(current)) setState({status: 'success', result});
    } catch (error) {
      if (!version.isCurrent(current)) return;
      const retry = error instanceof PreparationClientError ? error.retryAfterSeconds : 0;
      setNow(Date.now()); setRetryUntil(retry ? Date.now() + retry * 1000 : 0);
      setState({status: 'error', message: error instanceof PreparationClientError ? error.message : 'Priprava ni uspela. Poskusite znova.'});
    } finally { if (version.isCurrent(current)) pending.current = false; }
  }
  const disabled = !hike || !preferences.success || state.status === 'loading' || remaining > 0;
  return <View style={styles.panel}>
    <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>Priprava na pot z UI</Text>
      <Text style={styles.headerText}>Izbirni predlogi za vaš pohod</Text></View>
    <View style={styles.body}>
      <Text style={styles.text}>Pri pripravi uporabimo izhodišče, cilj, datum, podatke o poti, do tri vremenske napovedi, do deset točk ob poti in vaše izbire. Če predloge ustvari Mistral, prejme tudi te podatke.</Text>
      <Text style={styles.heading}>Pohodniške izkušnje (izbirno)</Text>
      <View style={styles.choices}>{experiences.map(option => <Pressable key={option.label}
        accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{selected: experience === option.value}}
        onPress={() => { invalidate(); setExperience(option.value); }}
        style={[styles.choice, experience === option.value && styles.selected]}>
        <Text style={experience === option.value ? styles.selectedText : styles.text}>{option.label}</Text>
      </Pressable>)}</View>
      <Text style={styles.heading}>Razpoložljivi čas (minute, izbirno)</Text>
      <TextInput accessibilityLabel="Razpoložljivi čas v minutah" keyboardType="number-pad" value={minutes} maxLength={5}
        placeholder="Brez omejitve" style={styles.input} onChangeText={value => { invalidate(); setMinutes(value); }} />
      {!preferences.success && <Text accessibilityRole="alert" style={styles.error}>Vnesite celo število od 1 do 1.440 ali pustite prazno.</Text>}
      {!hike && <Text style={styles.text}>Najprej načrtujte pohod.</Text>}
      {hike && state.status === 'idle' && <Text style={styles.text}>Izberite nastavitve ali takoj pripravite priporočila.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={state.status === 'loading' ? 'Pripravljam predloge…' : state.status === 'error' ? 'Poskusi znova' : 'Pripravi AI priporočila'}
        accessibilityState={{disabled, busy: state.status === 'loading'}} disabled={disabled} onPress={() => { void prepare(); }}
        style={[styles.action, disabled && styles.disabled]}>
        <Text style={styles.actionText}>{state.status === 'loading' ? 'Pripravljam predloge…' : state.status === 'error' ? 'Poskusi znova' : 'Pripravi AI priporočila'}</Text>
      </Pressable>
      {state.status === 'loading' && <ActivityIndicator color="#254f36" accessibilityLabel="Priprava priporočil poteka" />}
      {state.status === 'error' && <Text accessibilityRole="alert" style={styles.error}>{state.message}</Text>}
      {remaining > 0 && <Text accessibilityLiveRegion="polite" style={styles.text}>Ponovni poskus čez {formatSlovenianNumber(remaining)} s.</Text>}
      {state.status === 'success' && <PreparationContent result={state.result} />}
      <Text style={styles.safety}>{safety}</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  panel: {borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d6e2d4', overflow: 'hidden'},
  header: {backgroundColor: '#254f36', padding: 18, gap: 6}, title: {color: '#fff', fontSize: 23, fontWeight: '700'},
  headerText: {color: '#e9f2e3', fontSize: 16}, body: {padding: 12, gap: 10},
  text: {color: '#24392d', fontSize: 16, lineHeight: 24}, heading: {color: '#193d29', fontSize: 18, fontWeight: '700'},
  choices: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  choice: {minHeight: 48, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 24, borderWidth: 1, borderColor: '#61745c', justifyContent: 'center'},
  selected: {backgroundColor: '#254f36'}, selectedText: {color: '#fff', fontSize: 16},
  input: {minHeight: 48, borderWidth: 1, borderColor: '#61745c', borderRadius: 10, padding: 12, fontSize: 16, color: '#24392d'},
  action: {minHeight: 50, backgroundColor: '#254f36', borderRadius: 12, padding: 14, alignItems: 'center', justifyContent: 'center'},
  actionText: {color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center'}, disabled: {backgroundColor: '#657065'},
  sections: {gap: 10}, section: {gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#d6e2d4', backgroundColor: '#fafcf8'}, item: {gap: 2}, itemTitle: {fontSize: 16, fontWeight: '700', color: '#24392d'},
  provenance: {backgroundColor: '#fff0c9', padding: 14, borderRadius: 12, gap: 8},
  facts: {backgroundColor: '#edf3e9', padding: 12, borderRadius: 12, gap: 8},
  warning: {backgroundColor: '#fff6df', borderColor: '#e6ce94'},
  caption: {fontSize: 14, lineHeight: 20, color: '#394b3c'},
  stats: {flexDirection: 'row', flexWrap: 'wrap', gap: 12}, stat: {gap: 2},
  statValue: {fontSize: 18, fontWeight: '700', color: '#193d29'},
  detailsButton: {minHeight: 48, justifyContent: 'center'}, details: {gap: 8, borderTopWidth: 1, borderTopColor: '#d6e2d4', paddingTop: 8},
  safety: {fontSize: 14, lineHeight: 21, color: '#394b3c', borderTopWidth: 1, borderTopColor: '#d6e2d4', paddingTop: 14},
  error: {color: '#982121', fontSize: 16, lineHeight: 24},
});
