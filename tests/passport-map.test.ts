import { describe, expect, it } from 'vitest';
import { countries, countryCodes, mapSize } from '../src/data/world';
import { tripSchema, type Trip } from '../src/domain';
import { constrainMap, fitMap, focusMap, latestTripCountry, mapPoint, mixCamera, zoomMap, MAX_ZOOM } from '../src/particles/mapGeometry';

const viewport = { x: 16, y: 170, width: 361, height: 420 };
const trip = (patch: Partial<Trip> = {}): Trip => tripSchema.parse({
  id: '00000000-0000-4000-8000-000000000001', kind: 'trip', revision: 1, deleted: false,
  name: 'Trip', home: 'SGD', source: 'EUR', start: '2026-06-01', end: patch.start ?? '2026-06-01',
  budget: null, completed: false, countries: ['jp'], ...patch,
});
describe('Passport opening destination', () => {
  it('uses the latest start date, regardless of Passport stage ordering or completion', () => {
    const trips = [
      trip({ start: '2026-05-01', countries: ['th'] }),
      trip({ start: '2026-07-01', countries: ['au'] }),
      trip({ start: '2026-06-10', countries: ['jp', 'kr'], completed: true }),
      trip({ start: '2026-04-01', countries: ['gb'], completed: true }),
    ];
    expect(latestTripCountry(trips, '2026-06-15')).toBe('jp');
    expect(latestTripCountry([...trips].reverse(), '2026-06-15')).toBe('jp');
    expect(trips[0].countries).toEqual(['th']);
  });
  it('includes trips starting today and ignores deleted trips', () => {
    expect(latestTripCountry([
      trip({ start: '2026-06-15', countries: ['jp'], deleted: true }),
      trip({ start: '2026-06-15', countries: ['sg'] }),
      trip({ start: '2026-06-16', countries: ['au'] }),
    ], '2026-06-15')).toBe('sg');
  });
  it('retains the existing order when start dates tie', () => {
    expect(latestTripCountry([trip({ countries: ['kr'] }), trip()], '2026-06-15')).toBe('kr');
  });
  it('uses existing currency-based destinations for older trips without countries', () => {
    expect(latestTripCountry([trip({ countries: [], source: 'JPY' })], '2026-06-15')).toBe('jp');
  });
  it('opens the world when no eligible trip has a destination, without jumping to an older trip', () => {
    expect(latestTripCountry([], '2026-06-15')).toBeNull();
    expect(latestTripCountry([trip({ start: '2026-07-01' }), trip({ deleted: true })], '2026-06-15')).toBeNull();
    const destination = latestTripCountry([trip({ start: '2026-05-01' }), trip({ countries: [] })], '2026-06-15');
    expect(destination).toBeNull();
    expect(focusMap(destination, viewport)).toEqual(fitMap(viewport));
  });
});
describe('Passport map coordinates', () => {
  it('fits the entire world without distorting its aspect ratio', () => {
    const camera = fitMap(viewport);
    expect(camera.scale * mapSize.width).toBe(viewport.width);
    expect(camera.x).toBe(viewport.x);
    expect(camera.y + mapSize.height * camera.scale / 2).toBe(viewport.y + viewport.height / 2);
    const tall = fitMap({ x: 10, y: 20, width: 1000, height: 100 });
    expect(tall.scale * mapSize.height).toBe(100);
    expect(tall.y).toBe(20);
  });
  it('uses the exact card position at both ends of a reversible morph', () => {
    const card = fitMap({ x: 38, y: 220, width: 317, height: 170 });
    const fullscreen = focusMap('jp', viewport);
    expect(mixCamera(card, fullscreen, 0)).toEqual(card);
    const expanded = mixCamera(card, fullscreen, 1);
    expect(expanded.x).toBeCloseTo(fullscreen.x);
    expect(expanded.y).toBeCloseTo(fullscreen.y);
    expect(expanded.scale).toBeCloseTo(fullscreen.scale);
    const midway = mixCamera(card, fullscreen, 0.4);
    expect(mixCamera(card, midway, 0)).toEqual(card);
    expect(midway.scale).toBeGreaterThan(card.scale);
    expect(midway.scale).toBeLessThan(fullscreen.scale);
  });
  it('keeps the pinched map point underneath the moving fingers', () => {
    const start = fitMap(viewport);
    const anchor = { x: 180, y: 310 }, focal = { x: 215, y: 328 };
    const before = mapPoint(anchor.x, anchor.y, start);
    const camera = zoomMap(start, 3, anchor, focal, viewport);
    const after = mapPoint(focal.x, focal.y, camera);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it('limits zoom while preserving the focal point', () => {
    const start = fitMap(viewport), focal = { x: 180, y: 310 };
    expect(zoomMap(start, 100, focal, focal, viewport).scale).toBe(start.scale * MAX_ZOOM);
    expect(zoomMap(start, 0.01, focal, focal, viewport).scale).toBe(start.scale);
  });
  it('inverts the camera for country hit testing after pan and zoom', () => {
    const camera = { scale: 2.5, x: -850, y: -120 };
    const country = { x: 700, y: 235 };
    expect(mapPoint(country.x * camera.scale + camera.x, country.y * camera.scale + camera.y, camera)).toEqual(country);
  });
  it('centres undersized axes and prevents panning the whole map offscreen', () => {
    const base = fitMap(viewport);
    expect(constrainMap({ ...base, x: 9999, y: -9999 }, viewport)).toEqual(base);
    const right = constrainMap({ x: 9999, y: 9999, scale: base.scale * 5 }, viewport);
    expect(right.x).toBe(viewport.x);
    expect(right.y).toBe(viewport.y);
    const left = constrainMap({ x: -9999, y: -9999, scale: base.scale * 5 }, viewport);
    expect(left.x + mapSize.width * left.scale).toBeCloseTo(viewport.x + viewport.width);
    expect(left.y + mapSize.height * left.scale).toBeCloseTo(viewport.y + viewport.height);
  });
  it('keeps every destination area visible, including edge markers, at a bounded 3x zoom', () => {
    for (const rect of [viewport, { x: 16, y: 130, width: 288, height: 260 }]) {
      for (const code of countryCodes) {
        const camera = focusMap(code, rect);
        const [x, y] = countries[code].pin;
        const screenX = camera.x + x * camera.scale, screenY = camera.y + y * camera.scale;
        // Tiny-country circles can straddle the viewBox edge (Tuvalu's pin is at x=1003.2).
        const radius = countries[code].tiny ? 6 * camera.scale : 0;
        expect(camera.scale, code).toBe(fitMap(rect).scale * 3);
        expect(constrainMap(camera, rect), code).toEqual(camera);
        expect(screenX + radius, code).toBeGreaterThanOrEqual(rect.x);
        expect(screenX - radius, code).toBeLessThanOrEqual(rect.x + rect.width);
        expect(screenY + radius, code).toBeGreaterThanOrEqual(rect.y);
        expect(screenY - radius, code).toBeLessThanOrEqual(rect.y + rect.height);
      }
    }
  });
});
