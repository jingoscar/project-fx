import { globeCenters, globeSamples } from '../data/globe';
import type { CountryCode } from '../data/world';
import type { Pool } from './engine';
import type { MapRect } from './mapGeometry';

export interface GlobeFocus { longitude: number; latitude: number; zoom: number; request: number }
export function focusGlobe(code: CountryCode | null, zoom = 1, request = 0): GlobeFocus {
  const [longitude, latitude] = code ? globeCenters[code] : [0, 20];
  return { longitude: ((longitude + 540) % 360) - 180, latitude, zoom: Math.min(8, Math.max(1, zoom)), request };
}
export function globeCamera(rect: MapRect) {
  'worklet';
  const scale = Math.min(rect.width, rect.height) / 1000;
  return { x: rect.x + (rect.width - 1000 * scale) / 2, y: rect.y + (rect.height - 1000 * scale) / 2, scale };
}
export function projectGlobe(x: number, y: number, z: number, focus: GlobeFocus) {
  const lon = -focus.longitude * Math.PI / 180, lat = focus.latitude * Math.PI / 180;
  const rx = x * Math.cos(lon) + z * Math.sin(lon), rz = -x * Math.sin(lon) + z * Math.cos(lon);
  return { x: rx, y: y * Math.cos(lat) - rz * Math.sin(lat), z: y * Math.sin(lat) + rz * Math.cos(lat) };
}
export function globePool(visited: [CountryCode, string][], planned: CountryCode[], focus: GlobeFocus, version: number): Pool {
  const colors = new Map(visited);
  const rest: number[] = [], part: number[] = [], xs: number[] = [], ys: number[] = [];
  const indices = new Map<string, number>();
  const colorIndex = (code: string) => {
    if (indices.has(code)) return indices.get(code)!;
    const color = colors.get(code as CountryCode);
    const index = indices.size;
    indices.set(code, index);
    if (color) {
      const value = Number.parseInt(color.slice(1), 16);
      rest.push(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, 1);
    } else rest.push(1, 1, 1, planned.includes(code as CountryCode) ? 0.9 : 0.3);
    return index;
  };
  for (const [code, x, y, z] of globeSamples) {
    const point = projectGlobe(x, y, z, focus);
    if (point.z <= 0) continue;
    xs.push(500 + point.x * 500 / 1.12); ys.push(500 - point.y * 500 / 1.12); part.push(colorIndex(code));
  }
  if (!xs.length) throw new Error('Unable to render globe particles. Please reopen Passport.');
  return { version, xs, ys, part, rest, scatter: [...rest], width: 1000, height: 1000, radius: 400, push: 100 };
}
