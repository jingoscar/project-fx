// Build-time only: native meshes, borders and a small JS particle/centering companion.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoCentroid, geoEqualEarth, geoEquirectangular, geoStream } from 'd3-geo';
import { feature } from 'topojson-client';
import earcut, { deviation } from 'earcut';
import iso from 'i18n-iso-countries';
import { countries, countryCodes } from '../src/data/world.ts';

const require = createRequire(import.meta.url);
const atlas = require('world-atlas/countries-50m.json');
const features = feature(atlas, atlas.objects.countries).features;
const flatAtlas = require('world-atlas/countries-110m.json');
const flatFeatures = feature(flatAtlas, flatAtlas.objects.countries).features;
const flat = geoEqualEarth().fitWidth(1000, { type: 'FeatureCollection', features: flatFeatures.filter(f => f.id !== '010') });
const projection = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0);
const round = value => Math.round(value * 1e6) / 1e6;
const unit = ([lon, lat]) => {
  const a = lon * Math.PI / 180, b = lat * Math.PI / 180;
  return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)].map(round);
};
const centers = Object.fromEntries(countryCodes.map(code => [code, flat.invert(countries[code].pin).map(round)]));
const meshes = [];
const trianglesForParticles = [];
function inside(point, ring) {
  let contained = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i], [px, py] = ring[j];
    if ((y > point[1]) !== (py > point[1]) && point[0] < (px - x) * (point[1] - y) / (py - y) + x) contained = !contained;
  }
  return contained;
}
function mesh(code, geometry) {
  const vertices = [], indices = [], border = [], points = [], lookup = new Map();
  const vertex = point => {
    const key = point.map(round).join(',');
    if (!lookup.has(key)) { lookup.set(key, points.length); points.push(point); vertices.push(...unit(point)); }
    return lookup.get(key);
  };
  function triangle(a, b, c) {
    const edges = [[a, b, c], [b, c, a], [c, a, b]].map(edge => ({
      edge, length: Math.hypot(points[edge[0]][0] - points[edge[1]][0], points[edge[0]][1] - points[edge[1]][1]),
    })).sort((x, y) => y.length - x.length);
    if (edges[0].length > 5) {
      const [u, v, w] = edges[0].edge;
      const midpoint = vertex([(points[u][0] + points[v][0]) / 2, (points[u][1] + points[v][1]) / 2]);
      triangle(u, midpoint, w); triangle(midpoint, v, w);
      return;
    }
    const A = vertices.slice(a * 3, a * 3 + 3), B = vertices.slice(b * 3, b * 3 + 3), C = vertices.slice(c * 3, c * 3 + 3);
    const u = B.map((n, i) => n - A[i]), v = C.map((n, i) => n - A[i]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(...cross) / 2;
    if (area < 1e-12) return;
    indices.push(...(cross.reduce((sum, n, i) => sum + n * A[i], 0) > 0 ? [a, b, c] : [a, c, b]));
    trianglesForParticles.push({ code, A, B, C, area });
  }
  let rings, ring;
  geoStream(geometry, projection.stream({
    polygonStart() { rings = []; },
    lineStart() { ring = []; },
    point(x, y) { ring.push([x, -y]); },
    lineEnd() { if (ring.length >= 3) rings.push(ring); },
    polygonEnd() {
      const sorted = rings.map(points => ({ points, area: Math.abs(points.reduce((area, p, i) => {
        const q = points[(i + 1) % points.length]; return area + p[0] * q[1] - q[0] * p[1];
      }, 0)), parent: null, depth: 0 })).sort((a, b) => b.area - a.area);
      for (let i = 0; i < sorted.length; i++) {
        const current = sorted[i];
        current.parent = sorted.slice(0, i).reverse().find(other => inside(current.points[0], other.points)) ?? null;
        current.depth = current.parent ? current.parent.depth + 1 : 0;
        for (let p = 0; p < current.points.length; p++) {
          const a = current.points[p], b = current.points[(p + 1) % current.points.length];
          const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
          // The antimeridian cut joins polygons; it is not a country border.
          if (Math.abs(a[0]) === 180 && a[0] === b[0]) continue;
          for (let step = 0; step < steps; step++)
            for (const t of [step / steps, (step + 1) / steps]) border.push(...unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
        }
      }
      for (const outer of sorted.filter(r => r.depth % 2 === 0)) {
        const rings = [outer, ...sorted.filter(r => r.parent === outer && r.depth % 2 === 1)];
        const coordinates = [], holes = [], local = [];
        for (const [i, ring] of rings.entries()) {
          if (i) holes.push(local.length);
          for (const point of ring.points) { coordinates.push(...point); local.push(vertex(point)); }
        }
        const triangles = earcut(coordinates, holes);
        const error = deviation(coordinates, holes, 2, triangles);
        if (error > 1e-6) throw new Error(`Cannot triangulate ${code || 'unclaimed land'}: relative area deviation ${error}`);
        for (let i = 0; i < triangles.length; i += 3) triangle(...triangles.slice(i, i + 3).map(n => local[n]));
      }
    },
    sphere() { throw new Error('Unexpected whole-sphere feature'); },
  }));
  meshes.push({ code, vertices, indices, border });
}
for (const f of features) {
  const code = (f.id ? iso.numericToAlpha2(f.id) : f.properties.name === 'Kosovo' ? 'XK' : '')?.toLowerCase() ?? '';
  if (code === 'fr') {
    for (const [target, guiana] of [['fr', false], ['gf', true]])
      mesh(target, { type: 'MultiPolygon', coordinates: f.geometry.coordinates.filter(p =>
        (geoCentroid({ type: 'Polygon', coordinates: p })[0] < -20) === guiana) });
  } else mesh(countryCodes.includes(code) ? code : '', f);
}
let randomSeed = 42;
const random = () => { randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0; return randomSeed / 4294967296; };
const samples = [], area = trianglesForParticles.reduce((sum, t) => sum + t.area, 0);
let cursor = 0, accumulated = trianglesForParticles[0].area;
for (let i = 0; i < 6000; i++) {
  const target = (i + 0.5) / 6000 * area;
  while (accumulated < target && cursor < trianglesForParticles.length - 1) accumulated += trianglesForParticles[++cursor].area;
  const { code, A, B, C } = trianglesForParticles[cursor];
  const r = Math.sqrt(random()), s = random();
  const point = A.map((n, i) => n * (1 - r) + B[i] * r * (1 - s) + C[i] * r * s);
  const length = Math.hypot(...point);
  samples.push([code, ...point.map(n => round(n / length))]);
}
const pins = countryCodes.filter(code => countries[code].tiny).map(code => ({ code, point: unit(centers[code]) }));
const root = new URL('../', import.meta.url);
writeFileSync(new URL('modules/travel-native/ios/GlobeGeometry.json', root), JSON.stringify({ version: 1, meshes, pins }));
writeFileSync(new URL('src/data/globe.ts', root), `// Generated by scripts/generate-globe.mjs from Natural Earth. Do not edit.
import type { CountryCode } from './world';
export const globeCenters: Record<CountryCode, [number, number]> = ${JSON.stringify(centers)};
export const globeSamples: [string, number, number, number][] = ${JSON.stringify(samples)};
`);
console.log(`Globe: ${meshes.length} meshes, ${meshes.reduce((n, m) => n + m.indices.length / 3, 0)} triangles, ${pins.length} microstate pins.`);
