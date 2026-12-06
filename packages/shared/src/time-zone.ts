import { z } from 'zod';

// F5: destination time zones. Pure helpers over Intl; no clock, no device zone, no I/O.
// Instants are epoch milliseconds; every user-facing timestamp is an ISO 8601 string
// with the explicit UTC offset of the zone it was formatted for.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string): Intl.DateTimeFormat {
  let value = formatters.get(zone);
  if (!value) {
    value = new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    formatters.set(zone, value);
  }
  return value;
}

export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+){0,2}$/.test(zone) || zone.length > 64) return false;
  try { formatter(zone); return true; } catch { return false; }
}
export const TimeZoneIdSchema = z.string().refine(isValidTimeZone, 'Expected an IANA time zone identifier.');

type Parts = {year: number; month: number; day: number; hour: number; minute: number; second: number};
function partsAt(zone: string, epochMs: number): Parts {
  const out: Record<string, number> = {};
  for (const part of formatter(zone).formatToParts(new Date(epochMs))) if (part.type !== 'literal') out[part.type] = Number(part.value);
  return {year: out.year!, month: out.month!, day: out.day!, hour: out.hour! % 24, minute: out.minute!, second: out.second!};
}
/** UTC offset of `zone` at the instant, in whole minutes (positive east of UTC). */
export function zoneOffsetMinutes(zone: string, epochMs: number): number {
  const p = partsAt(zone, epochMs);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((local - Math.floor(epochMs / 1000) * 1000) / 60000);
}
const pad = (value: number, length = 2) => String(Math.abs(value)).padStart(length, '0');
export function formatOffset(minutes: number): string {
  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}
/** ISO 8601 with the zone's offset at that instant, e.g. 2027-07-10T08:00:00+02:00. */
export function toIsoInZone(epochMs: number, zone: string): string {
  const p = partsAt(zone, epochMs);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${formatOffset(zoneOffsetMinutes(zone, epochMs))}`;
}
export function calendarDateInZone(epochMs: number, zone: string): string {
  const p = partsAt(zone, epochMs);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}
export function clockInZone(epochMs: number, zone: string): string {
  const p = partsAt(zone, epochMs);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}
/** Adds whole calendar days to a YYYY-MM-DD date (pure calendar arithmetic). */
export function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const OFFSET_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
/** Parses ISO 8601 with an explicit offset into an instant plus that offset (minutes). */
export function parseOffsetIso(value: string): {epochMs: number; offsetMinutes: number} | null {
  const match = OFFSET_ISO.exec(value);
  if (!match) return null;
  const offsetMinutes = match[7] === 'Z' ? 0 : (match[7]![0] === '-' ? -1 : 1) * (Number(match[7]!.slice(1, 3)) * 60 + Number(match[7]!.slice(4, 6)));
  const [y, mo, d, h, mi] = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5])];
  const second = Number(match[6] ?? 0);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || second > 59) return null;
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi, second));
  if (local.getUTCFullYear() !== y || local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d) return null;
  return {epochMs: local.getTime() - offsetMinutes * 60000, offsetMinutes};
}

export type LocalDeparture =
  | {status: 'ok'; epochMs: number; offsetMinutes: number; iso: string; ambiguous: boolean}
  | {status: 'gap'} | {status: 'invalid'};
/**
 * Resolves a wall-clock date/time in a zone to an absolute instant.
 * A time that does not exist (DST gap) is rejected. A time that occurs twice (DST fold)
 * resolves to the EARLIER occurrence and reports `ambiguous`; the offset is part of the result.
 */
export function resolveLocalDeparture(zone: string, date: string, time: string): LocalDeparture {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m || !t || !isValidTimeZone(zone)) return {status: 'invalid'};
  const naive = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2]));
  if (new Date(naive).toISOString().slice(0, 10) !== date) return {status: 'invalid'};
  const offsets = new Set([zoneOffsetMinutes(zone, naive - 86400000), zoneOffsetMinutes(zone, naive + 86400000)]);
  const valid = [...offsets].map(offset => ({offset, epochMs: naive - offset * 60000}))
    .filter(candidate => zoneOffsetMinutes(zone, candidate.epochMs) === candidate.offset)
    .sort((a, b) => a.epochMs - b.epochMs);
  if (!valid.length) return {status: 'gap'};
  const first = valid[0]!;
  return {status: 'ok', epochMs: first.epochMs, offsetMinutes: first.offset, iso: toIsoInZone(first.epochMs, zone), ambiguous: valid.length > 1};
}
/** True when the stored departure's offset is the zone's real offset at that instant. */
export function offsetMatchesZone(iso: string, zone: string): boolean {
  const parsed = parseOffsetIso(iso);
  return parsed !== null && isValidTimeZone(zone) && zoneOffsetMinutes(zone, parsed.epochMs) === parsed.offsetMinutes;
}
