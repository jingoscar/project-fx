import { AlphaType, ColorType, FillType, Skia, type SkCanvas, type SkPath, type SkTypeface } from '@shopify/react-native-skia';
import { PUSH_RATIO, RADIUS_RATIO, type Pool } from './engine';

export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';
export const fontFiles: Record<FontWeight, number> = {
  regular: require('../../assets/fonts/Poppins-Regular.ttf'),
  medium: require('../../assets/fonts/Poppins-Medium.ttf'),
  semibold: require('../../assets/fonts/Poppins-SemiBold.ttf'),
  bold: require('../../assets/fonts/Poppins-Bold.ttf'),
};

// What the particles should form. `fireworks` is the celebration burst; text uses the bundled Poppins.
export type ParticleShapeSpec =
  | { kind: 'fireworks' }
  | { kind: 'text'; text: string; weight?: FontWeight; tracking?: number }
  | { kind: 'path'; d: string; evenOdd?: boolean };
export interface ParticleTints {
  color: string;
  scatterColor: string;
  accentColor: string;
  accentScatterColor: string;
}
// White particles on ink cards; the icon's electric-blue dot stays blue. Scattered particles flash electric blue / white.
export const defaultTints: ParticleTints = { color: '#FFFFFF', scatterColor: '#3D7BFF', accentColor: '#2F6BFF', accentScatterColor: '#FFFFFF' };

interface Bounds { left: number; top: number; right: number; bottom: number }
interface Part { draw: (canvas: SkCanvas) => void; bounds: Bounds; color: string; scatterColor: string }

export const weightOf = (spec: ParticleShapeSpec): FontWeight | null =>
  spec.kind === 'text' ? spec.weight ?? 'bold' : null;

const paint = () => { const p = Skia.Paint(); p.setColor(Skia.Color('white')); p.setAntiAlias(true); return p; };
// Text is drawn glyph by glyph so tracking works the same on iOS and web (Skia web has no text-to-path).
function textPart(text: string, typeface: SkTypeface, size: number, tracking: number, x0: number, baseline: number) {
  const font = Skia.Font(typeface, size);
  const glyphs = Array.from(text).map(glyph => ({ glyph, width: font.getTextWidth(glyph) }));
  const width = glyphs.reduce((sum, g) => sum + g.width + tracking, 0);
  const { ascent, descent } = font.getMetrics();
  return {
    width,
    bounds: { left: x0, top: baseline + ascent, right: x0 + Math.max(width, 1), bottom: baseline + descent },
    draw: (canvas: SkCanvas) => {
      const p = paint();
      let x = x0;
      for (const g of glyphs) { canvas.drawText(g.glyph, x, baseline, p, font); x += g.width + tracking; }
    },
  };
}
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
// One burst of tapered rays tipped with sparks, around a bright core.
function burst(cx: number, cy: number, r: number, rays: number) {
  let d = ellipse(cx, cy, r * 0.1, r * 0.1);
  for (let i = 0; i < rays; i++) {
    const [x, y] = [Math.cos((i / rays) * Math.PI * 2), Math.sin((i / rays) * Math.PI * 2)];
    const at = (dist: number, side: number) => `${cx + x * dist - y * side} ${cy + y * dist + x * side}`;
    const [inner, outer, w] = [r * 0.28, r * 0.8, r * 0.07];
    d += `M${at(inner, w)}L${at(outer, w * 0.3)}L${at(outer, -w * 0.3)}L${at(inner, -w)}Z${ellipse(cx + x * r * 0.94, cy + y * r * 0.94, r * 0.05, r * 0.05)}`;
  }
  return d;
}
// A big white burst with smaller brand-blue ones around it, on a 300x240 grid. Earlier parts own overlapping pixels.
function fireworksParts(tints: ParticleTints): Part[] {
  const path = (d: string) => Skia.Path.MakeFromSVGString(d)!;
  return [
    { ...pathPart(path(burst(48, 52, 44, 10) + burst(256, 70, 40, 10) + burst(246, 200, 26, 8)), tints), color: tints.accentColor, scatterColor: tints.accentScatterColor },
    pathPart(path(burst(150, 118, 100, 16)), tints),
  ];
}
export function pathPart(path: SkPath, tints: ParticleTints): Part {
  const b = path.computeTightBounds();
  return { draw: canvas => canvas.drawPath(path, paint()), bounds: { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }, color: tints.color, scatterColor: tints.scatterColor };
}
export function buildParts(spec: ParticleShapeSpec, typeface: SkTypeface | null, tints: ParticleTints): Part[] {
  if (spec.kind === 'path') {
    const path = Skia.Path.MakeFromSVGString(spec.d);
    if (!path || path.isEmpty()) return [];
    if (spec.evenOdd) path.setFillType(FillType.EvenOdd);
    return [pathPart(path, tints)];
  }
  if (spec.kind === 'fireworks') return fireworksParts(tints);
  if (!typeface) return [];
  if (!spec.text.trim()) return [];
  const part = textPart(spec.text, typeface, 200, (spec.tracking ?? 0) * 200, 0, 0);
  return [{ ...part, color: tints.color, scatterColor: tints.scatterColor }];
}

const union = (all: Bounds[]) => all.reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }));
interface Fit { scale: number; ox: number; oy: number; bounds: Bounds }
function fit(bounds: Bounds, width: number, height: number, padding: number): Fit | null {
  const bw = bounds.right - bounds.left, bh = bounds.bottom - bounds.top;
  const innerW = width - padding * 2, innerH = height - padding * 2;
  if (!(bw > 0) || !(bh > 0) || innerW <= 0 || innerH <= 0) return null;
  const scale = Math.min(innerW / bw, innerH / bh);
  return { scale, ox: (width - bw * scale) / 2, oy: (height - bh * scale) / 2, bounds };
}
// Like the original's getImageData pass: draw each part offscreen and keep pixels with alpha > 128.
function rasterize(parts: Part[], f: Fit, width: number, height: number) {
  const surface = Skia.Surface.Make(width, height);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const owner = new Uint8Array(width * height);
  parts.forEach((part, index) => {
    canvas.clear(Skia.Color('transparent'));
    canvas.save();
    canvas.translate(f.ox, f.oy);
    canvas.scale(f.scale, f.scale);
    canvas.translate(-f.bounds.left, -f.bounds.top);
    part.draw(canvas);
    canvas.restore();
    surface.flush();
    const pixels = surface.makeImageSnapshot().readPixels(0, 0, { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
    if (!pixels) return;
    for (let i = 0; i < owner.length; i++) if (!owner[i] && pixels[i * 4 + 3] > 128) owner[i] = index + 1;
  });
  return owner;
}
const rgba = (color: string) => Array.from(Skia.Color(color));

export interface SampleOptions { count: number; padding: number; radius?: number; push?: number; version: number; rand?: () => number; bounds?: Bounds }
export const MAX_POOL = 60000;
// Returns every inked pixel of the fitted, centred shape as respawn targets (uniform over the shape, like the original).
export function samplePool(parts: Part[], width: number, height: number, options: SampleOptions): Pool {
  const rand = options.rand ?? Math.random;
  const empty: Pool = { version: options.version, xs: [], ys: [], part: [], rest: [], scatter: [], width, height, radius: 0, push: 0 };
  if (!parts.length || options.count <= 0 || width <= 0 || height <= 0) return empty;
  // Pass 1 uses font metrics, which include empty space above capitals; pass 2 refits to the inked pixels.
  const rough = fit(options.bounds ?? union(parts.map(p => p.bounds)), width, height, options.padding);
  const first = rough && rasterize(parts, rough, width, height);
  if (!rough || !first) return empty;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let i = 0; i < first.length; i++) {
    if (!first[i]) continue;
    const x = i % width, y = (i - x) / width;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) return empty;
  const toShape = (px: number, origin: number, start: number) => start + (px - origin) / rough.scale;
  const tight = fit({
    left: toShape(minX, rough.ox, rough.bounds.left), right: toShape(maxX + 1, rough.ox, rough.bounds.left),
    top: toShape(minY, rough.oy, rough.bounds.top), bottom: toShape(maxY + 1, rough.oy, rough.bounds.top),
  }, width, height, options.padding);
  // Maps keep their geographic viewBox: tight ink bounds would move the hit targets.
  const owner = options.bounds ? first : (tight && rasterize(parts, tight, width, height)) || first;
  const pool = { ...empty, rest: parts.flatMap(p => rgba(p.color)), scatter: parts.flatMap(p => rgba(p.scatterColor)) };
  let inked = 0;
  for (let i = 0; i < owner.length; i++) if (owner[i]) inked++;
  const keep = Math.min(1, MAX_POOL / Math.max(1, inked));
  let top = height, bottom = -1;
  for (let i = 0; i < owner.length; i++) {
    if (!owner[i] || (keep < 1 && rand() > keep)) continue;
    const x = i % width, y = (i - x) / width;
    pool.xs.push(x); pool.ys.push(y); pool.part.push(owner[i] - 1);
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  const drawn = Math.max(1, bottom - top + 1);
  return { ...pool, radius: options.radius ?? drawn * RADIUS_RATIO, push: options.push ?? drawn * PUSH_RATIO };
}
