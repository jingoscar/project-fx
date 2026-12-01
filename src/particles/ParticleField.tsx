import React, { useCallback, useEffect, useMemo } from 'react';
import { AlphaType, Atlas, ColorType, Skia, type SkColor, type SkRSXform } from '@shopify/react-native-skia';
import { makeMutable, useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { FRAME_MS, emptyField, retarget, step, type Field, type Pool, type Pointer } from './engine';

const SPRITE = 4;
const spriteRect = Skia.XYWHRect(0, 0, SPRITE, SPRITE);
let spriteImage: ReturnType<typeof Skia.Image.MakeImage> = null;
function sprite() {
  spriteImage ??= Skia.Image.MakeImage({ width: SPRITE, height: SPRITE, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul },
    Skia.Data.fromBytes(new Uint8Array(SPRITE * SPRITE * 4).fill(255)), SPRITE * 4);
  return spriteImage;
}

// One field can be drawn in both the card and its full-screen overlay without restarting its particles.
export function useParticleField(pool: SharedValue<Pool | null>, n: number, assemble: boolean, paused: boolean, size = 1) {
  const reduced = useReducedMotion();
  const image = useMemo(sprite, []);
  const sprites = useMemo(() => new Array(n).fill(spriteRect), [n]);
  const transforms = useMemo(() => makeMutable<SkRSXform[]>(Array.from({ length: n }, () => Skia.RSXform(0, 0, -SPRITE, -SPRITE))), [n]);
  const colors = useMemo(() => makeMutable<SkColor[]>(Array.from({ length: n }, () => Skia.Color('transparent'))), [n]);
  const field = useMemo(() => makeMutable<Field>(emptyField()), [n]);
  const pointer = useSharedValue<Pointer>({ x: 0, y: 0, active: false });
  const tick = useCallback((info: { timeSincePreviousFrame: number | null }) => {
    'worklet';
    const p = pool.get();
    if (!p) return;
    const f = field.get();
    let changed = false;
    if (f.version !== p.version || f.reduced !== reduced) {
      retarget(f, p, n, Math.random, assemble && f.n === 0, reduced);
      changed = true;
    }
    const moved = step(f, p, pointer.get(), info.timeSincePreviousFrame ?? FRAME_MS, Math.random);
    if (!changed && !moved) return;
    transforms.modify(list => {
      'worklet';
      for (let i = 0; i < list.length; i++) {
        if (i < f.n) list[i].set(f.size[i] * size / SPRITE, 0, f.x[i], f.y[i]);
        else list[i].set(0, 0, -SPRITE, -SPRITE);
      }
      return list;
    });
    colors.modify(list => {
      'worklet';
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (i >= f.n) { c[3] = 0; continue; }
        const source = f.scattered[i] ? p.scatter : p.rest;
        const o = f.part[i] * 4;
        c[0] = source[o]; c[1] = source[o + 1]; c[2] = source[o + 2]; c[3] = source[o + 3];
      }
      return list;
    });
  }, [pool, field, pointer, transforms, colors, n, assemble, reduced, size]);
  const frame = useFrameCallback(tick, false);
  useEffect(() => {
    frame.setActive(!paused && n > 0);
    return () => frame.setActive(false);
  }, [frame, paused, n, tick]);
  return { image, sprites, transforms, colors, pointer };
}

export function ParticleField({ scene }: { scene: ReturnType<typeof useParticleField> }) {
  return scene.image ? <Atlas image={scene.image} sprites={scene.sprites} transforms={scene.transforms}
    colors={scene.colors} colorBlendMode="modulate" /> : null;
}
