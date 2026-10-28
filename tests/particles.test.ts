import { describe, expect, it } from 'vitest';
import { FRAME_MS, emptyField, particleCount, retarget, step, type Pool } from '../src/particles/engine';

function seeded(seed = 1) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
function pool(version: number, x: number, y: number, radius = 240, push = 60): Pool {
  return { version, xs: [x], ys: [y], part: [0], rest: [1, 1, 1, 1], scatter: [0, 0.86, 1, 1], width: 400, height: 200, radius, push };
}
const idle = { x: 0, y: 0, active: false };

describe('particle engine (port of v0 logo particles)', () => {
  it('scales the particle count with area and respects the ceiling', () => {
    expect(particleCount(0, 100)).toBe(0);
    expect(particleCount(100, 100)).toBe(900);
    expect(particleCount(1000, 1000)).toBe(2400);
    expect(particleCount(100, 100, 2, 5000)).toBe(1800);
  });
  it('assembles from scattered dust, then springs home 10% per 60 Hz frame', () => {
    const rand = seeded();
    const field = emptyField();
    const p = pool(1, 100, 50);
    retarget(field, p, 3, rand, true, false);
    expect(field.n).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(field.bx[i]).toBe(100);
      expect(field.size[i]).toBeGreaterThanOrEqual(0.5);
      expect(field.size[i]).toBeLessThan(1.5);
      expect(field.life[i]).toBeGreaterThanOrEqual(50);
      expect(field.life[i]).toBeLessThan(150);
    }
    field.x[0] = 0; field.y[0] = 50; field.life[0] = 1000;
    step(field, p, idle, FRAME_MS, rand);
    expect(field.x[0]).toBeCloseTo(10);
  });
  it('runs at the same speed on 120 Hz displays', () => {
    const a = emptyField(), b = emptyField(), p = pool(1, 100, 50);
    retarget(a, p, 1, seeded(), false, false); retarget(b, p, 1, seeded(), false, false);
    a.x[0] = b.x[0] = 0; a.life[0] = b.life[0] = 1000;
    step(a, p, idle, FRAME_MS, Math.random);
    step(b, p, idle, FRAME_MS / 2, Math.random); step(b, p, idle, FRAME_MS / 2, Math.random);
    expect(b.x[0]).toBeCloseTo(a.x[0]);
  });
  it('pushes particles away from the pointer exactly like the original', () => {
    const field = emptyField(), p = pool(1, 100, 50);
    retarget(field, p, 1, seeded(), false, false);
    field.life[0] = 1000;
    step(field, p, { x: 40, y: 50, active: true }, FRAME_MS, Math.random);
    // distance 60 of 240 -> force 0.75 -> moved 45 px directly away from the pointer
    expect(field.x[0]).toBeCloseTo(145);
    expect(field.y[0]).toBeCloseTo(50);
    expect(field.scattered[0]).toBe(1);
    step(field, p, idle, FRAME_MS, Math.random);
    expect(field.scattered[0]).toBe(0);
    expect(field.x[0]).toBeCloseTo(140.5);
  });
  it('ignores the pointer outside the radius or when inactive', () => {
    const field = emptyField(), p = pool(1, 100, 50);
    retarget(field, p, 1, seeded(), false, false);
    field.life[0] = 1000;
    step(field, p, { x: 100, y: 300, active: true }, FRAME_MS, Math.random);
    step(field, p, { x: 101, y: 50, active: false }, FRAME_MS, Math.random);
    expect(field.x[0]).toBe(100);
    expect(field.scattered[0]).toBe(0);
  });
  it('respawns expired particles on a new target', () => {
    const field = emptyField(), p: Pool = { ...pool(1, 10, 10), xs: [10, 300], ys: [10, 150], part: [0, 0] };
    const rand = seeded(7);
    retarget(field, p, 50, rand, false, false);
    field.life.fill(0.5);
    step(field, p, idle, FRAME_MS, rand);
    for (let i = 0; i < 50; i++) {
      expect(field.x[i]).toBe(field.bx[i]);
      expect(field.life[i]).toBeGreaterThanOrEqual(50);
    }
  });
  it('morphs: existing particles keep their position and glide to the new shape', () => {
    const field = emptyField();
    retarget(field, pool(1, 10, 10), 2, seeded(), false, false);
    retarget(field, pool(2, 300, 150), 2, seeded(), true, false);
    expect(field.version).toBe(2);
    expect(field.x[0]).toBe(10);
    expect(field.bx[0]).toBe(300);
  });
  it('honours Reduce Motion: particles sit still on the shape and ignore touch', () => {
    const field = emptyField(), p = pool(1, 100, 50);
    retarget(field, p, 2, seeded(), true, true);
    expect(field.x[0]).toBe(100);
    expect(step(field, p, { x: 100, y: 50, active: true }, FRAME_MS, Math.random)).toBe(false);
    expect(field.x[0]).toBe(100);
  });
  it('draws nothing when the shape has no area', () => {
    const field = emptyField();
    retarget(field, { ...pool(1, 0, 0), xs: [], ys: [], part: [] }, 100, seeded(), true, false);
    expect(field.n).toBe(0);
    expect(step(field, pool(1, 0, 0), idle, FRAME_MS, Math.random)).toBe(false);
  });
});
