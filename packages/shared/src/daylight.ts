import { z } from 'zod';
import { CalendarDateSchema } from './contracts';
import { POI_BOUNDS } from './poi';
import { OffsetIsoSchema } from './schedule';

// F6b D13: sunrise and sunset at a trail's start for a chosen date. Needs no walking-time model, so it works while ETAs are off.
export const DAYLIGHT_ZONE = 'Europe/Ljubljana';
export const DaylightRequestSchema = z.strictObject({
  latitude: z.number().finite().min(POI_BOUNDS.minLatitude).max(POI_BOUNDS.maxLatitude),
  longitude: z.number().finite().min(POI_BOUNDS.minLongitude).max(POI_BOUNDS.maxLongitude),
  date: CalendarDateSchema,
});
export type DaylightRequest = z.infer<typeof DaylightRequestSchema>;
export const DaylightResponseSchema = z.strictObject({
  date: CalendarDateSchema, timeZone: z.literal(DAYLIGHT_ZONE), sunrise: OffsetIsoSchema, sunset: OffsetIsoSchema,
  retrievedAt: z.string().datetime(), source: z.literal('open-meteo'),
});
export type DaylightResponse = z.infer<typeof DaylightResponseSchema>;
