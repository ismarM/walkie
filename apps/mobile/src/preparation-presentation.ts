import { formatHikingDuration, type PreparationSuggestions } from '@walkie/shared';

const food = /(?:^|[^\p{L}])(?:vod[aeiou]|hran[aeiou]|prehran\p{L}*|hidracij\p{L}*|tekočin\p{L}*|prigriz\p{L}*|malic\p{L}*|obrok\p{L}*|pitj\p{L}*|pijač\p{L}*)(?=$|[^\p{L}])/u;
const firstAid = /(?:^|[^\p{L}])(?:prv[aeoi]\s+pomo[čc](?:i|jo)?|obliž\p{L}*|povoj\p{L}*|sanitet\p{L}*)(?=$|[^\p{L}])/u;
export const uniqueText = (items: string[]) => [...new Set(items)];
// Equipment already has a home in the checklist. Never copy it into topic advice.
// Ambiguous tips remain general; exact duplicates already shown elsewhere are omitted.
export function preparationTopics(suggestions: PreparationSuggestions) {
  const shown = new Set([suggestions.summary,...suggestions.warnings,...suggestions.weatherConsiderations,
    ...suggestions.equipment.map(entry => entry.reason)]);
  const tips = uniqueText(suggestions.tips).filter(text => !shown.has(text));
  const matches = (pattern: RegExp, text: string) => pattern.test(text.normalize('NFC').toLocaleLowerCase('sl'));
  return {
    food:tips.filter(text => matches(food,text) && !matches(firstAid,text)),
    firstAid:tips.filter(text => matches(firstAid,text) && !matches(food,text)),
    tips:tips.filter(text => matches(food,text) === matches(firstAid,text)),
  };
}
// Exact seconds comparison, independent of model prose. Route duration and time
// budget are already visible above; this notice gives only their difference.
export function preparationTimeMessage(durationSeconds: number, availableMinutes: number | null) {
  if (availableMinutes === null) return 'Razpoložljivi čas ni določen. Dodajte čas za odmore.';
  const difference=availableMinutes*60-durationSeconds;
  const gap=Math.abs(difference)<60 ? 'manj kot 1 min' : formatHikingDuration(Math.abs(difference));
  if (difference<0) return `Manjka ${gap}. Izberite krajšo pot ali si zagotovite več časa.`;
  if (difference===0) return 'Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.';
  return `Časovna rezerva: ${gap}. Upoštevajte še odmore in morebitne zamude.`;
}
