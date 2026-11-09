/** Display-only Slovenian formatting; never changes authoritative numeric data. */
export function formatSlovenianNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('sl-SI', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true,
  }).format(value);
}

export function formatHikingDistance(meters: number): string {
  return `${formatSlovenianNumber(meters / 1000, 1)} km`;
}

export function formatHikingDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0
    ? `${formatSlovenianNumber(hours)} h ${formatSlovenianNumber(minutes % 60)} min`
    : `${formatSlovenianNumber(minutes)} min`;
}
