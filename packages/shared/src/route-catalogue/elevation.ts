// F6C C1: elevation sample hygiene (pure).

/** Linear interpolation across runs of at most 4 missing samples (100 m), and only while ≤ 5 % of the samples are missing (F6 §5.3). */
export function fillShortGaps(samples: readonly (number | null)[]): {values: (number | null)[]; interpolated: number; remaining: number} {
  const values = [...samples];
  const missing = values.filter(v => v === null).length;
  if (missing === 0 || missing / values.length > 0.05) return {values, interpolated: 0, remaining: missing};
  let interpolated = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== null) continue;
    let j = i; while (j < values.length && values[j] === null) j++;
    if (i > 0 && j < values.length && j - i <= 4) {
      for (let k = i; k < j; k++) values[k] = values[i - 1]! + (values[j]! - values[i - 1]!) * (k - i + 1) / (j - i + 1);
      interpolated += j - i;
    }
    i = j;
  }
  return {values, interpolated, remaining: values.filter(v => v === null).length};
}

