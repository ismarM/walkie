import type { LngLat } from '../geo';
import type { MapFrame } from './contract';

// Web Mercator helpers: x and y run from 0 to 1, y grows to the south.
export const EARTH_CIRCUMFERENCE_METERS = 40075016.686;
export const mercatorX = (longitude: number) => (longitude + 180) / 360;
export const mercatorY = (latitude: number) => { const r = latitude * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
export const longitudeAt = (x: number) => x * 360 - 180;
export const latitudeAt = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
/** Ground metres of one whole Mercator unit at a latitude. */
export const metersPerUnit = (latitude: number) => EARTH_CIRCUMFERENCE_METERS * Math.cos(latitude * Math.PI / 180);

/** Maps coordinates to a page or picture of the given size. */
export function projector(frame: MapFrame, width: number, height: number) {
  const x0 = mercatorX(frame.west), x1 = mercatorX(frame.east), y0 = mercatorY(frame.north), y1 = mercatorY(frame.south);
  return ([longitude, latitude]: LngLat): [number, number] => [(mercatorX(longitude) - x0) / (x1 - x0) * width, (mercatorY(latitude) - y0) / (y1 - y0) * height];
}
export const inFrame = (frame: MapFrame, [longitude, latitude]: LngLat) =>
  longitude >= frame.west && longitude <= frame.east && latitude >= frame.south && latitude <= frame.north;

export type TileXY = {x: number; y: number};
export function tilesInFrame(frame: MapFrame, zoom: number): TileXY[] {
  const n = 2 ** zoom, tiles: TileXY[] = [];
  const x1 = Math.floor(mercatorX(frame.east) * n), y1 = Math.floor(mercatorY(frame.south) * n);
  for (let y = Math.floor(mercatorY(frame.north) * n); y <= y1; y++) for (let x = Math.floor(mercatorX(frame.west) * n); x <= x1; x++) tiles.push({x, y});
  return tiles;
}
export const tileFrame = ({x, y}: TileXY, zoom: number): MapFrame => {
  const n = 2 ** zoom;
  return {west: longitudeAt(x / n), east: longitudeAt((x + 1) / n), north: latitudeAt(y / n), south: latitudeAt((y + 1) / n)};
};
