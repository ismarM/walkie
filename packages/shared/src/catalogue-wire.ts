import { create, equals } from '@bufbuild/protobuf';
import { homeRoutes, type HomeRoute } from './catalogue';
import { DifficultyLevel, PublishedRouteSchema, type PublishedRoute } from './gen/walkie/spike/v1/catalogue_pb';
const levels = {unknown: DifficultyLevel.UNKNOWN, easy: DifficultyLevel.EASY,
  demanding: DifficultyLevel.DEMANDING, 'very-demanding': DifficultyLevel.VERY_DEMANDING};
export function encodeCatalogueRoute(route: HomeRoute) {
  return create(PublishedRouteSchema, {...route, difficulty: {...route.difficulty, level: levels[route.difficulty.level]},
    preset: route.preset ? {start: route.preset.start, end: route.preset.end, sourceUrls: [...route.preset.sources]} : undefined});
}
// The client accepts only the existing version of the sourced catalogue. This is
// deliberately strict: changed/unknown remote facts require a later domain schema.
export function decodeCatalogueRoute(wire: PublishedRoute | undefined): HomeRoute {
  const route = homeRoutes.find(item => item.id === wire?.id);
  if (!route || !wire || !equals(PublishedRouteSchema, encodeCatalogueRoute(route), wire))
    throw new Error('Unsupported or invalid catalogue record');
  return {
    id: wire.id, name: wire.name, region: wire.region, description: wire.description,
    itinerary: wire.itinerary, durationSeconds: wire.durationSeconds,
    ...(wire.durationUpperSeconds === undefined ? {} : {durationUpperSeconds: wire.durationUpperSeconds}),
    ...(wire.distanceMeters === undefined ? {} : {distanceMeters: wire.distanceMeters}),
    ...(wire.ascentMeters === undefined ? {} : {ascentMeters: wire.ascentMeters}),
    ...(wire.summitMeters === undefined ? {} : {summitMeters: wire.summitMeters}),
    tag: wire.tag, regional: wire.regional,
    difficulty: route.difficulty.level === 'unknown' ? {level: 'unknown'} : {
      level: route.difficulty.level, sourceUrl: wire.difficulty!.sourceUrl!,
      classification: wire.difficulty!.classification!,
    },
    source: {name: wire.source!.name, url: wire.source!.url, checked: wire.source!.checked},
    photo: {author: wire.photo!.author, title: wire.photo!.title, url: wire.photo!.url,
      license: wire.photo!.license, licenseUrl: wire.photo!.licenseUrl},
    preset: wire.preset ? {
      start: {latitude: wire.preset.start!.latitude, longitude: wire.preset.start!.longitude},
      end: {latitude: wire.preset.end!.latitude, longitude: wire.preset.end!.longitude},
      sources: [...wire.preset.sourceUrls],
    } : null,
  };
}
