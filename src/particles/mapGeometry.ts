import { countries, mapSize, type CountryCode } from '../data/world';
import { localDate, tripCountries, type Trip } from '../domain';

export interface MapRect { x: number; y: number; width: number; height: number }
export type MapCamera = { x: number; y: number; scale: number };
export const MAX_ZOOM = 8;

export function latestTripCountry(trips: Trip[], today = localDate()): CountryCode | null {
  let latest: Trip | undefined;
  for (const trip of trips) {
    if (!trip.deleted && trip.start <= today && (!latest || trip.start > latest.start)) latest = trip;
  }
  return latest ? tripCountries(latest)[0] ?? null : null;
}

export function fitMap(rect: MapRect): MapCamera {
  'worklet';
  const scale = Math.min(rect.width / mapSize.width, rect.height / mapSize.height);
  return { scale, x: rect.x + (rect.width - mapSize.width * scale) / 2, y: rect.y + (rect.height - mapSize.height * scale) / 2 };
}
export function focusMap(code: CountryCode | null, rect: MapRect): MapCamera {
  const base = fitMap(rect);
  if (!code) return base;
  const scale = base.scale * 3;
  const [x, y] = countries[code].pin;
  return constrainMap({ scale, x: rect.x + rect.width / 2 - x * scale, y: rect.y + rect.height / 2 - y * scale }, rect);
}
export function constrainMap(camera: MapCamera, rect: MapRect): MapCamera {
  'worklet';
  const base = fitMap(rect);
  const scale = Math.max(base.scale, Math.min(base.scale * MAX_ZOOM, camera.scale));
  const width = mapSize.width * scale, height = mapSize.height * scale;
  return {
    scale,
    x: width <= rect.width ? rect.x + (rect.width - width) / 2 : Math.max(rect.x + rect.width - width, Math.min(rect.x, camera.x)),
    y: height <= rect.height ? rect.y + (rect.height - height) / 2 : Math.max(rect.y + rect.height - height, Math.min(rect.y, camera.y)),
  };
}
export function zoomMap(start: MapCamera, factor: number, anchor: { x: number; y: number }, focal: { x: number; y: number }, rect: MapRect): MapCamera {
  'worklet';
  const base = fitMap(rect).scale;
  const scale = Math.max(base, Math.min(base * MAX_ZOOM, start.scale * factor));
  const ratio = scale / start.scale;
  return { scale, x: focal.x - (anchor.x - start.x) * ratio, y: focal.y - (anchor.y - start.y) * ratio };
}
export function mapPoint(x: number, y: number, camera: MapCamera) {
  'worklet';
  return { x: (x - camera.x) / camera.scale, y: (y - camera.y) / camera.scale };
}
export function mixCamera(from: MapCamera, to: MapCamera, progress: number): MapCamera {
  'worklet';
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress, scale: from.scale + (to.scale - from.scale) * progress };
}
