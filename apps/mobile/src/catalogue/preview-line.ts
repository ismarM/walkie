import { catalogueWalkingSeconds, formatHikingDuration, formatSlovenianNumber, type RouteDetail } from '@walkie/shared';
import type { CataloguePreviewLine } from '../screens/NavigationPreviewScreen';
import { measuredFigures, UNREVIEWED_LABEL } from './catalogue-format';

export const catalogueCoordinates = (detail: Pick<RouteDetail, 'geometry'>) =>
  detail.geometry.coordinates.map(([longitude, latitude]) => ({latitude, longitude}));

/** What the 3D screen shows for a catalogue route: its own line, the figures of its details, labelled as unreviewed, never "verified". */
export function cataloguePreviewLine(detail: RouteDetail): CataloguePreviewLine {
  const seconds = catalogueWalkingSeconds(detail);
  const icon = {distance: 'arrow-left-right', ascent: 'terrain'} as const;
  return {
    coordinates: catalogueCoordinates(detail),
    metrics: [...measuredFigures(detail).map(figure => [icon[figure.key], figure.label, figure.value] as CataloguePreviewLine['metrics'][number]),
      ...(seconds === null ? [] : [['clock-outline', 'Čas hoje', `≈ ${formatHikingDuration(seconds)}`] as CataloguePreviewLine['metrics'][number]])],
    caption: `Pot iz kataloga · ${UNREVIEWED_LABEL}`,
    sheetTitle: 'Pot iz kataloga',
    note: `Označena pot po OpenStreetMap${detail.ascentMeters === null ? '. Višin za to pot nimamo zanesljivih' : `, višine GURS (${formatSlovenianNumber(detail.ascentMeters)} m vzpona)`}. ${UNREVIEWED_LABEL}: pot je sestavljena samodejno in je nihče ni ročno pregledal.${seconds === null ? '' : ` Čas je ocena ${detail.loop ? 'za cel krog' : 'v eno smer'} brez odmorov.`}`,
  };
}
