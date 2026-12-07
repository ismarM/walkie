import { formatSlovenianNumber, type RouteDetail } from '@walkie/shared';
import type { CataloguePreviewLine } from '../screens/NavigationPreviewScreen';
import { measuredFigures, UNREVIEWED_LABEL } from './catalogue-format';

export const catalogueCoordinates = (detail: Pick<RouteDetail, 'geometry'>) =>
  detail.geometry.coordinates.map(([longitude, latitude]) => ({latitude, longitude}));

/** What the 3D screen shows for a catalogue route: its own line and measured figures, labelled as unreviewed. No time, no "verified". */
export function cataloguePreviewLine(detail: RouteDetail): CataloguePreviewLine {
  const figures = measuredFigures(detail);
  const icon = {distance: 'arrow-left-right', ascent: 'terrain', descent: 'arrow-down-bold-outline', highest: 'image-filter-hdr'} as const;
  return {
    coordinates: catalogueCoordinates(detail),
    metrics: figures.filter(figure => figure.key !== 'descent').map(figure => [icon[figure.key], figure.label, figure.value]),
    caption: `Pot iz kataloga · ${UNREVIEWED_LABEL}`,
    sheetTitle: 'Pot iz kataloga',
    note: `Označena pot po OpenStreetMap${detail.ascentMeters === null ? '. Višin za to pot nimamo zanesljivih' : `, višine GURS (${formatSlovenianNumber(detail.ascentMeters)} m vzpona)`}. ${UNREVIEWED_LABEL}: pot je sestavljena samodejno in je nihče ni ročno pregledal. Časa ne prikazujemo, ker še ni preverjen.`,
  };
}
