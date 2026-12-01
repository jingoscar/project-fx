import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { globeCenters, globeSamples } from '../src/data/globe';
import { countryCodes } from '../src/data/world';
import { focusGlobe, globeCamera, globePool, projectGlobe } from '../src/particles/globeGeometry';

type Mesh = { code: string; vertices: number[]; indices: number[]; border: number[] };
const asset: { version: number; meshes: Mesh[]; pins: { code: string; point: number[] }[] } =
  JSON.parse(readFileSync(new URL('../modules/travel-native/ios/GlobeGeometry.json', import.meta.url), 'utf8'));

describe('spherical country geometry', () => {
  it('centres every selectable country, including microstates and dateline islands, on the visible hemisphere', () => {
    expect(Object.keys(globeCenters)).toHaveLength(countryCodes.length);
    for (const code of countryCodes) {
      const focus = focusGlobe(code);
      expect(focus.longitude).toBeGreaterThanOrEqual(-180);
      expect(focus.longitude).toBeLessThanOrEqual(180);
      expect(focus.latitude).toBeGreaterThanOrEqual(-90);
      expect(focus.latitude).toBeLessThanOrEqual(90);
      const a = focus.longitude * Math.PI / 180, b = focus.latitude * Math.PI / 180;
      const projected = projectGlobe(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b), focus);
      expect(projected.x).toBeCloseTo(0);
      expect(projected.y).toBeCloseTo(0);
      expect(projected.z).toBeCloseTo(1);
      expect(asset.meshes.some(mesh => mesh.code === code) || asset.pins.some(pin => pin.code === code)).toBe(true);
    }
  });
  it('contains finite unit-sphere vertices and outward triangles that stay above the ocean surface', () => {
    expect(asset.version).toBe(1);
    let triangles = 0;
    for (const mesh of asset.meshes) {
      expect(mesh.vertices.length % 3).toBe(0);
      expect(mesh.indices.length % 3).toBe(0);
      expect(mesh.border.length % 6).toBe(0);
      const points: number[][] = [];
      for (let i = 0; i < mesh.vertices.length; i += 3) {
        const point = mesh.vertices.slice(i, i + 3);
        expect(Math.hypot(...point)).toBeCloseTo(1, 5);
        points.push(point);
      }
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => points[index]);
        expect(a && b && c).toBeTruthy();
        const u = b.map((n, k) => n - a[k]), v = c.map((n, k) => n - a[k]);
        const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        expect(cross.reduce((sum, n, k) => sum + n * a[k], 0)).toBeGreaterThan(0);
        // Native land radius is 1.006; even triangle interiors must sit above the unit ocean.
        expect(Math.hypot(...a.map((n, k) => (n + b[k] + c[k]) / 3)) * 1.006).toBeGreaterThan(1);
        triangles++;
      }
      expect(mesh.border.every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeGreaterThan(10000);
  });
  it('preserves both French territories and the dateline without triangles across the planet', () => {
    expect(asset.meshes.some(m => m.code === 'gf')).toBe(true);
    expect(asset.meshes.some(m => m.code === 'fr')).toBe(true);
    for (const code of ['ru', 'fj', 'us']) {
      const mesh = asset.meshes.find(m => m.code === code)!;
      expect(mesh.indices.length).toBeGreaterThan(0);
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const points = mesh.indices.slice(i, i + 3).map(index => mesh.vertices.slice(index * 3, index * 3 + 3));
        for (let k = 0; k < 3; k++) expect(Math.hypot(...points[k].map((n, j) => n - points[(k + 1) % 3][j]))).toBeLessThan(0.1);
      }
    }
  });
  it('projects only front-facing particle samples and keeps visited colours', () => {
    expect(globeSamples).toHaveLength(6000);
    const pool = globePool([['jp', '#FF0000']], ['sg'], focusGlobe('jp'), 3);
    expect(pool.version).toBe(3);
    expect(pool.xs.length).toBeGreaterThan(1000);
    expect(pool.xs.length).toBeLessThan(6000);
    expect(pool.xs.every(x => x >= 0 && x <= 1000)).toBe(true);
    expect(pool.ys.every(y => y >= 0 && y <= 1000)).toBe(true);
    expect(pool.part).toHaveLength(pool.xs.length);
    expect(pool.rest.join(',')).toContain('1,0,0,1');
    expect(globePool([], [], focusGlobe('us'), 4).xs).not.toEqual(pool.xs);
  });
  it('fits a circular globe into both preview and full-screen rectangles without distortion', () => {
    expect(globeCamera({ x: 10, y: 20, width: 300, height: 170 })).toEqual({ x: 75, y: 20, scale: 0.17 });
    expect(globeCamera({ x: 16, y: 171, width: 361, height: 429 })).toEqual({ x: 16, y: 205, scale: 0.361 });
    expect(focusGlobe('jp', 99).zoom).toBe(8);
    expect(focusGlobe(null, 0).zoom).toBe(1);
  });
});
