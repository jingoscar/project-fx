// Faithful port of the v0 "logo particles" physics, written as worklets so it runs on the UI thread.
// Original constants (per 60 Hz frame): spring 0.1, life 50-150 frames, size 0.5-1.5, scatter radius 240 / push 60
// for a 120px-tall logo. Time is normalised to 60 Hz so ProMotion displays animate at the same speed.

export interface Pool {
  version: number;
  // Respawn targets sampled uniformly inside the shape, in canvas points.
  xs: number[];
  ys: number[];
  part: number[];
  // RGBA (0-1) per shape part, flattened: [r, g, b, a, r, g, b, a, ...].
  rest: number[];
  scatter: number[];
  width: number;
  height: number;
  radius: number;
  push: number;
}
export interface Field {
  version: number;
  n: number;
  x: number[];
  y: number[];
  bx: number[];
  by: number[];
  size: number[];
  life: number[];
  part: number[];
  scattered: number[];
  reduced: boolean;
}
export interface Pointer { x: number; y: number; active: boolean }

export const FRAME_MS = 1000 / 60;
export const SPRING = 0.1;
export const RADIUS_RATIO = 2;
export const PUSH_RATIO = 0.5;

export function emptyField(): Field {
  'worklet';
  return { version: -1, n: 0, x: [], y: [], bx: [], by: [], size: [], life: [], part: [], scattered: [], reduced: false };
}
// Particle count follows the drawing area, like the original, with an explicit ceiling for battery life.
export function particleCount(width: number, height: number, density = 1, max = 2400) {
  'worklet';
  if (!(width > 0) || !(height > 0)) return 0;
  return Math.max(0, Math.min(max, Math.round(width * height * 0.09 * density)));
}
function respawn(field: Field, pool: Pool, i: number, rand: () => number) {
  'worklet';
  const k = Math.floor(rand() * pool.xs.length);
  field.bx[i] = pool.xs[k];
  field.by[i] = pool.ys[k];
  field.part[i] = pool.part[k];
  field.size[i] = rand() * 1 + 0.5;
  field.life[i] = rand() * 100 + 50;
}
// Points the field at a new shape. Particles that already exist keep their position and glide to new targets (morph).
export function retarget(field: Field, pool: Pool, n: number, rand: () => number, assemble: boolean, reduced: boolean) {
  'worklet';
  const previous = field.n;
  field.version = pool.version;
  field.reduced = reduced;
  field.n = pool.xs.length ? n : 0;
  for (let i = 0; i < field.n; i++) {
    respawn(field, pool, i, rand);
    field.scattered[i] = 0;
    if (reduced) { field.x[i] = field.bx[i]; field.y[i] = field.by[i]; }
    else if (i >= previous) {
      field.x[i] = assemble ? rand() * pool.width : field.bx[i];
      field.y[i] = assemble ? rand() * pool.height : field.by[i];
    }
  }
}
// Advances the field by one display frame of dtMs. Returns false when nothing can move.
export function step(field: Field, pool: Pool, pointer: Pointer, dtMs: number, rand: () => number) {
  'worklet';
  if (field.reduced || field.n === 0) return false;
  const dt = Math.min(4, Math.max(0, dtMs / FRAME_MS));
  const spring = 1 - Math.pow(1 - SPRING, dt);
  const { radius, push } = pool;
  for (let i = 0; i < field.n; i++) {
    const dx = pointer.x - field.x[i];
    const dy = pointer.y - field.y[i];
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (pointer.active && distance < radius) {
      const force = (radius - distance) / radius;
      const angle = Math.atan2(dy, dx);
      field.x[i] = field.bx[i] - Math.cos(angle) * force * push;
      field.y[i] = field.by[i] - Math.sin(angle) * force * push;
      field.scattered[i] = 1;
    } else {
      field.x[i] += (field.bx[i] - field.x[i]) * spring;
      field.y[i] += (field.by[i] - field.y[i]) * spring;
      field.scattered[i] = 0;
    }
    field.life[i] -= dt;
    if (field.life[i] <= 0) {
      respawn(field, pool, i, rand);
      field.x[i] = field.bx[i];
      field.y[i] = field.by[i];
    }
  }
  return true;
}
