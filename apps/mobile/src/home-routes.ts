import { HikePlanRequestSchema, formatHikingDistance, formatHikingDuration, formatSlovenianNumber } from '@walkie/shared';

import { type HomeRoute } from '@walkie/shared';
export { homeRoutes, filterHomeRoutes, type HomeRoute, type RouteDifficulty } from '@walkie/shared';

export function homeRoutePreset(route: HomeRoute, date: string) {
  if (!route.preset) return null;
  const result = HikePlanRequestSchema.safeParse({ start: route.preset.start, end: route.preset.end, date });
  return result.success ? result.data : null;
}

export function publishedRouteSummary(route: HomeRoute): string {
  const duration = route.durationUpperSeconds === undefined ? formatHikingDuration(route.durationSeconds)
    : `${formatSlovenianNumber(route.durationSeconds / 60)}–${formatSlovenianNumber(route.durationUpperSeconds / 60)} min`;
  return [route.distanceMeters === undefined ? null : formatHikingDistance(route.distanceMeters),
    `≈ ${duration}`, route.ascentMeters === undefined ? null : `↑ ${formatSlovenianNumber(route.ascentMeters)} m`]
    .filter(value => value !== null).join(' · ');
}

export function missingRouteFacts(route: HomeRoute): string | null {
  if (route.distanceMeters === undefined && route.ascentMeters === undefined) return 'Razdalja in vzpon nista navedena.';
  if (route.distanceMeters === undefined) return 'Razdalja ni navedena.';
  if (route.ascentMeters === undefined) return 'Vzpon ni naveden.';
  return null;
}
