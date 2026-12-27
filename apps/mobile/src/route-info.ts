import { formatHikingDistance, formatSlovenianNumber, listedCatalogueRoute, listedPhotoRoute, routeFigures, verifiedTrail,
  type HikePlanResponse, type HomeRoute, type ListedRoute, type RouteDetail, type RouteSummary, type VerifiedTrail } from '@walkie/shared';
import { areaName, difficultyOf, ELEVATION_MISSING, HOLD_NOTE, HOLD_TEXT, regionName, sourceLinks, START_LABEL, UNREVIEWED_EXPLANATION, VERIFIED_EXPLANATION } from './catalogue/catalogue-format';
import type { LineStatus } from './components/RouteStatusChip';
import { missingRouteFacts, publishedRouteSummary, type RouteDifficulty } from './home-routes';
import { figuresLine, walkingLabel } from './my-routes/format';
import { mapCoordinates } from './planning';
import { detailsStrings as t, strings } from './strings';

// UI5: what the route details screen shows, for every kind of route. Pure, so it is unit-tested without React Native.
// Rule: a figure is measured on the route's own line, or it is the published one and says so. What is not known is left out.

type LatLng = {latitude: number; longitude: number};
export type RouteFigure = {label: string; value: string; spoken: string};
export type RouteProfile = {points: readonly (readonly [number, number])[]; min: number; max: number; distanceMeters: number};
/** The line on the map. A calculated one says so and has its own figures; they are not the figures of the route. */
export type RouteLine = {coordinates: LatLng[]; calculated: string | null; profile: RouteProfile | null; /** Why there is no profile. */ missing: string | null; credit: string};
export type RouteLink = {label: string; url: string};
export type RouteSheet = {
  description: string; facts: string[]; points: {id: string; label: string; along: string}[];
  /** Figures of the published description; null for a route that has none. */
  published: string[] | null;
  difficulty: string[]; checksIntro: string[]; checks: {id: string; label: string; passed: boolean}[]; credits: string[]; links: RouteLink[]; share: string;
};
export type RouteInfo = {
  id: string; name: string; area: string; difficulty: RouteDifficulty; figures: RouteFigure[];
  /** Whose figures these are, when they are not measured on the route's own line. */
  figuresNote: string | null;
  direction: string; status: LineStatus | null; holds: string[]; photoCredit: string | null;
  /** Null while the route itself has not been loaded (only its entry in the list is known). */
  line: RouteLine | null; sheet: RouteSheet | null;
};

const meters = (value: number) => `${formatSlovenianNumber(Math.round(value))} m`;
const slovenianDate = (iso: string) => iso.split('-').reverse().map(Number).join('. ');

function figuresOf(route: ListedRoute): RouteFigure[] {
  const known: RouteFigure[] = [];
  if (route.distanceMeters !== null) { const value = formatHikingDistance(route.distanceMeters); known.push({label: t.distance, value, spoken: `${t.distance}: ${value}`}); }
  if (route.ascentMeters !== null) { const value = meters(route.ascentMeters); known.push({label: t.ascent, value, spoken: `${t.ascent}: ${value}`}); }
  if (route.walkingSeconds !== null) { const value = walkingLabel(route.walkingSeconds, route.walkingUpperSeconds); known.push({label: t.walkingTime, value: `≈ ${value}`, spoken: `${t.walkingTime}: približno ${value}`}); }
  return known;
}
const coordinatesOf = (line: readonly (readonly [number, number, ...unknown[]])[]): LatLng[] => line.map(([longitude, latitude]) => ({latitude, longitude}));
function profileOf(points: RouteDetail['profile'], figures: {distanceMeters: number; minElevationMeters: number | null; maxElevationMeters: number | null}): RouteProfile | null {
  return points && figures.minElevationMeters !== null && figures.maxElevationMeters !== null
    ? {points, min: figures.minElevationMeters, max: figures.maxElevationMeters, distanceMeters: figures.distanceMeters} : null;
}
const heightsFact = (min: number | null, max: number | null, descent: number | null) =>
  [min === null ? null : `Najnižje ${meters(min)}`, max === null ? null : `najvišje ${meters(max)}`, descent === null ? null : `spust ${meters(descent)}`].filter(Boolean).join(' · ');

function difficultyText(difficulty: RouteDifficulty): string[] {
  return difficulty.level === 'unknown' ? [t.difficultyUnknown] : [`Po viru: ${difficulty.classification}.`, t.difficultyScope];
}

/** A photo route. With a verified trail it is that trail; without one it keeps the published figures and has no line of its own. */
export function photoRouteInfo(route: HomeRoute): RouteInfo {
  const trail = verifiedTrail(route.id), source = route.source.name.split(' · ')[0]!;
  const missing = missingRouteFacts(route);
  return {
    id: route.id, name: route.name, area: route.region, difficulty: route.difficulty, figures: figuresOf(listedPhotoRoute(route)),
    figuresNote: trail ? null : t.publishedBy(source), direction: `${t.oneWay} · ${route.itinerary.split(' · ')[0]}`, status: trail ? 'verified' : null, holds: [],
    photoCredit: `Foto: ${route.photo.title} · ${route.photo.author} · ${route.photo.license}. Prikaz je obrezan.`,
    line: trail ? trailLine(trail) : null,
    sheet: {
      description: route.description,
      facts: [route.itinerary, route.tag, ...(route.summitMeters === undefined ? [] : [`Vrh ${meters(route.summitMeters)} · nadmorska višina, ne vzpon poti.`]),
        ...(trail ? [heightsFact(trail.stats.minElevationMeters, trail.stats.maxElevationMeters, trail.stats.descentMeters), t.timeNote(false)] : [])],
      points: (trail?.keyPoints ?? []).map(point => ({id: point.osmId, label: point.label, along: formatHikingDistance(point.alongMeters)})),
      published: [publishedRouteSummary(route), ...(missing ? [missing] : []), `${route.source.name} · preverjeno ${slovenianDate(route.source.checked)}`],
      difficulty: difficultyText(route.difficulty),
      checksIntro: trail ? [VERIFIED_EXPLANATION, t.exactLine,
        ...(trail.trimmedStartMeters > 0 ? [`Trasa se začne pri izhodišču objavljenega opisa; prvih ${meters(trail.trimmedStartMeters)} označene poti skozi naselje ni vključenih.`] : []),
        `Preverjeno ${slovenianDate(trail.provenance.verifiedAt)} · primerjava z opisom in OpenStreetMap, ne terenski ogled.`]
        : [t.noTrail, route.preset ? t.plannerPoints : t.plannerManual, t.checkBefore],
      checks: trail?.checks.map(({id, label, passed}) => ({id, label, passed})) ?? [],
      credits: [...(trail ? [`Trasa: ${trail.provenance.attribution}, ${trail.provenance.licence.name}`, ...(trail.elevation.status === 'verified' ? [`Višine: ${trail.elevation.attribution}`] : [])] : []),
        `Foto: ${route.photo.title} · ${route.photo.author} · ${route.photo.license}`],
      links: [{label: 'Izvirni opis poti', url: route.source.url},
        ...(route.difficulty.level === 'unknown' ? [] : [{label: 'Vir zahtevnosti', url: route.difficulty.sourceUrl}]),
        ...(route.preset?.sources.map((url, index) => ({label: `Vir izbrane točke ${index + 1}`, url})) ?? []),
        ...(trail ? [{label: `Trasa: OpenStreetMap relacija ${trail.provenance.relation.id}`, url: trail.provenance.relation.url},
          {label: `Licenca trase · ${trail.provenance.licence.name}`, url: trail.provenance.licence.url},
          ...(trail.elevation.status === 'verified' ? [{label: `Licenca višin · ${trail.elevation.dataset}`, url: trail.elevation.licence.url}] : [])] : []),
        {label: 'Izvirna fotografija', url: route.photo.url}, {label: `Licenca fotografije · ${route.photo.license}`, url: route.photo.licenseUrl}],
      share: `${route.name} · ${route.source.url}`,
    },
  };
}
function trailLine(trail: VerifiedTrail): RouteLine {
  const {provenance, elevation} = trail;
  return {coordinates: coordinatesOf(trail.geometry.coordinates), calculated: null, profile: profileOf(trail.profile, trail.stats), missing: trail.profile ? null : ELEVATION_MISSING,
    credit: `${provenance.attribution}, ${provenance.licence.name}${elevation.status === 'verified' ? ` · Višine: ${elevation.attribution}` : ''}`};
}

/** A catalogue route from its entry in the list: name, figures and warnings, before the route itself has loaded. */
export function summaryRouteInfo(route: RouteSummary): RouteInfo {
  return {
    id: route.id, name: route.name, area: [areaName(route), regionName(route)].filter(Boolean).join(' · '), difficulty: difficultyOf(route),
    figures: figuresOf(listedCatalogueRoute(route)), figuresNote: null,
    direction: route.loop ? t.loop : [t.oneWay, route.from && route.to ? `${route.from} → ${route.to}` : null].filter(Boolean).join(' · '),
    status: 'unreviewed', holds: route.holds.length ? [...route.holds.map(hold => HOLD_TEXT[hold]), HOLD_NOTE] : [], photoCredit: null, line: null, sheet: null,
  };
}
export function catalogueRouteInfo(detail: RouteDetail): RouteInfo {
  const {provenance} = detail, heights = heightsFact(detail.minElevationMeters, detail.maxElevationMeters, detail.descentMeters);
  return {
    ...summaryRouteInfo(detail),
    line: {coordinates: coordinatesOf(detail.geometry.coordinates), calculated: null, profile: profileOf(detail.profile, detail), missing: detail.profile ? null : ELEVATION_MISSING,
      credit: `${provenance.attribution}, ${provenance.licence.name}${provenance.elevation ? ` · Višine: ${provenance.elevation.attribution}` : ''}`},
    sheet: {
      description: detail.description.text,
      facts: [`Začetek: ${START_LABEL[detail.startAccess]}${detail.from ? ` (${detail.from})` : ''}${detail.destination.name ? ` · cilj: ${detail.destination.name}` : ''}`,
        ...(heights ? [heights] : []), ...(detail.ascentMeters === null ? [ELEVATION_MISSING] : [t.timeNote(detail.loop)])],
      points: detail.keyPoints.map(point => ({id: point.osmId, label: point.label, along: formatHikingDistance(point.alongMeters)})),
      published: null, difficulty: difficultyText(difficultyOf(detail)),
      checksIntro: [UNREVIEWED_EXPLANATION, t.exactLine,
        `Preveritve so strojne (struktura poti, dolžina, višine). Pot je bila sestavljena ${slovenianDate(detail.checkedAt)} iz relacije OSM v${provenance.osm.version}.`],
      checks: detail.checks.map(({id, label, passed}) => ({id, label, passed})),
      credits: [`Trasa: ${provenance.attribution}, ${provenance.licence.name}`, ...(provenance.elevation ? [`Višine: ${provenance.elevation.attribution}`] : []),
        ...(provenance.municipality ? [`Občina začetka: ${provenance.municipality} · statistična regija po Eurostat LAU–NUTS (CC BY 4.0)`] : [])],
      links: sourceLinks(detail), share: `${detail.name} · ${provenance.osm.url}`,
    },
  };
}

/** Piramida (§3.4): an automatic calculation between two sourced points, with its own figures under the map. */
export function calculatedLine(plan: HikePlanResponse): RouteLine {
  const {route} = plan;
  return {coordinates: mapCoordinates(route.geometry), profile: null, missing: null, credit: strings.routing,
    calculated: figuresLine({distanceMeters: route.distanceMeters, ascentMeters: route.elevationGainMeters ?? null, walkingSeconds: routeFigures(route, null).walkingSeconds}).text};
}
