import { Skia, type SkPath } from '@shopify/react-native-skia';
import { countries, countryCodes, mapSize, unclaimedLand, type CountryCode } from '../data/world';
import { defaultTints, pathPart, samplePool } from './shapes';

export const MAP_PARTICLES = 6000;
const paths = new Map<CountryCode, SkPath>();
function parse(d: string): SkPath {
  const path = Skia.Path.MakeFromSVGString(d);
  if (!path) throw new Error('Unable to draw the world map.');
  return path;
}
export function countryPath(code: CountryCode): SkPath {
  const cached = paths.get(code);
  if (cached) return cached;
  const country = countries[code];
  const path = country.path && !country.tiny ? parse(country.path) : Skia.Path.Make().addCircle(...country.pin, 6);
  paths.set(code, path);
  return path;
}
let land: SkPath | undefined;
export function worldPath(): SkPath {
  return land ??= parse([unclaimedLand, ...countryCodes.map(code => countries[code].path ?? '')].join(''));
}
export function worldPool(visited: [CountryCode, string][], planned: CountryCode[], version: number) {
  const part = (path: SkPath, color: string) => pathPart(path, { ...defaultTints, color, scatterColor: color });
  const outlines = Skia.Path.Make();
  for (const code of planned) {
    if (visited.some(([seen]) => seen === code)) continue;
    const path = countryPath(code).copy();
    if (!countries[code].tiny && !path.dash(3, 2, 0)) throw new Error('Unable to draw planned destinations.');
    const stroke = path.stroke({ width: 2 });
    if (!stroke) throw new Error('Unable to draw planned destinations.');
    outlines.addPath(stroke);
  }
  const parts = [
    ...visited.map(([code, color]) => part(countryPath(code), color)),
    ...outlines.isEmpty() ? [] : [part(outlines, '#FFFFFF')],
    part(worldPath(), 'rgba(255,255,255,0.28)'),
  ];
  const pool = samplePool(parts, mapSize.width, mapSize.height, { count: MAP_PARTICLES, padding: 0, version,
    bounds: { left: 0, top: 0, right: mapSize.width, bottom: mapSize.height } });
  if (!pool.xs.length) throw new Error('Unable to render the world map. Please reopen Passport.');
  return pool;
}
export function hitCountry(x: number, y: number, scale: number, pins: CountryCode[]): CountryCode | null {
  let closest: CountryCode | null = null;
  let distance = 12 / scale;
  for (const code of pins) {
    if (!countries[code].tiny && countries[code].path) continue;
    const [px, py] = countries[code].pin;
    const d = Math.hypot(x - px, y - py);
    if (d < distance) { closest = code; distance = d; }
  }
  if (closest) return closest;
  for (const code of countryCodes) {
    if (!countries[code].tiny && countries[code].path && countryPath(code).contains(x, y)) return code;
  }
  return null;
}
