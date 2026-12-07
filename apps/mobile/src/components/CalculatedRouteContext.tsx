import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { formatSlovenianNumber } from '@walkie/shared';
import type { AssociatedRoutePlan } from '../route-details';
import { routeWeatherSamples } from '../planning';
import { colors, radii, spacing, typography } from '../theme';
import { Button, Disclosure, Icon } from './ui';

export function CalculatedRouteContext({associated, onPrepare, onPlan}: {
  associated: AssociatedRoutePlan | null; onPrepare: () => void; onPlan: () => void;
}) {
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.3;
  const samples = associated ? routeWeatherSamples(associated.plan.route.geometry, associated.plan.weather.samples) : [];
  return <View testID="calculated-route-context" style={styles.root}>
    {associated && <View style={styles.weather}>
      <Text accessibilityRole="header" style={typography.heading}>Napoved za izračunano povezavo</Text>
      <Text style={typography.caption}>Izračunana povezava · {associated.hike.date}</Text>
      {associated.plan.weather.status === 'available' ? <>
        <View testID="details-forecast-grid" style={styles.grid}>
          {samples.map((sample, index) => <View key={index} testID={`details-forecast-${index}`} style={[styles.sample, stacked && styles.stacked]}>
            <Text style={styles.label}>{['Izhodišče','Sredina','Cilj'][index]}</Text>
            {sample ? <>
              <Text style={styles.temperature}>{formatSlovenianNumber(sample.temperatureC, 1)} °C</Text>
              <Text style={styles.value}>Padavine {formatSlovenianNumber(sample.precipitationProbability)} %</Text>
              <Text style={styles.value}>Veter {formatSlovenianNumber(sample.windSpeedKmh)} km/h</Text>
            </> : <Text style={styles.value}>Ni podatka</Text>}
          </View>)}
        </View>
        <Text style={styles.note}>Dnevne najvišje vrednosti · Open-Meteo. Ne opisujejo vremena ob uri prihoda.</Text>
        <Disclosure title="Podrobnosti napovedi">
          <Text style={typography.caption}>Vir napovedi: Open-Meteo.</Text>
          {associated.plan.weather.samples.map((sample,index) => <Text key={index} style={typography.caption}>
            {sample.date} · {formatSlovenianNumber(sample.latitude,4)}; {formatSlovenianNumber(sample.longitude,4)}
          </Text>)}
          <Text style={typography.caption}>Manjkajočih vzorcev ne nadomeščamo. Napoved velja za izračunano povezavo, ne potrjuje objavljene trase.</Text>
        </Disclosure>
      </> : <Text style={typography.caption}>Napoved za izračunano povezavo ni na voljo.</Text>}
    </View>}
    <View testID="details-ai-preview" style={styles.card}>
      <View style={styles.heading}><Icon name="shield-check-outline" size={24} />
        <Text accessibilityRole="header" style={typography.heading}>Priprava na pohod</Text></View>
      <Text style={typography.caption}>{associated ? 'Časovnica, vreme ob prihodih ter seznam oblačil in opreme za tvoj izračun.'
        : 'Za časovnico, vreme in seznam opreme najprej izračunaj veljavno pot.'}</Text>
      <Button title={associated ? 'Odpri pripravo' : 'Najprej načrtuj pot'} variant={associated ? 'primary' : 'secondary'}
        onPress={associated ? onPrepare : onPlan} />
    </View>
  </View>;
}
const styles = StyleSheet.create({
  root: {gap: spacing.md}, weather: {gap: spacing.sm},
  card: {padding: spacing.md, borderRadius: radii.card, backgroundColor: colors.soft, gap: spacing.sm},
  heading: {flexDirection:'row', alignItems:'center', gap:spacing.sm, flexWrap:'wrap'},
  grid: {flexDirection:'row',flexWrap:'wrap',gap:6},
  sample: {flexBasis:88,flexGrow:1,flexShrink:1,padding:10,backgroundColor:colors.surface,borderRadius:radii.control,gap:3},
  stacked: {flexBasis:'100%'}, label: {...typography.caption,fontWeight:'700',color:colors.primary},
  temperature: {...typography.metric,fontSize:21,lineHeight:27},
  value: {...typography.caption,fontSize:11,lineHeight:16}, note: {...typography.caption,fontSize:11,lineHeight:16},
});
