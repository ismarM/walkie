import { formatHikingDuration } from './hiking-format';

/** Factual comparison of the route estimate and optional time budget, independent of AI. */
export function hikingTimeAdvice(durationSeconds: number, availableMinutes: number | null): string {
  if (availableMinutes === null) {
    return 'Razpoložljivi čas ni določen. Predvidenemu času hoje dodajte čas za odmore.';
  }
  const difference = availableMinutes * 60 - durationSeconds;
  const facts = `Na voljo: ${formatHikingDuration(availableMinutes * 60)}. Predvidena hoja: ${formatHikingDuration(durationSeconds)}.`;
  // Compare exact seconds; rounding the displayed estimate must not hide a deficit.
  const gap = Math.abs(difference) < 60 ? 'manj kot 1 min' : formatHikingDuration(Math.abs(difference));
  if (difference < 0) {
    return `${facts} Manjka ${gap}. Izberite krajšo pot ali si zagotovite več časa.`;
  }
  if (difference === 0) {
    return `${facts} Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.`;
  }
  return `${facts} Časovna rezerva: ${gap}. Upoštevajte še odmore in morebitne zamude.`;
}
