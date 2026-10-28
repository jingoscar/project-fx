import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { AlphaType, Atlas, Canvas, ColorType, Skia, useTypeface, type SkColor, type SkRSXform } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { makeMutable, useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { FRAME_MS, emptyField, particleCount, retarget, step, type Field, type Pool, type Pointer } from './engine';
import { buildParts, defaultTints, fontFiles, samplePool, weightOf, type ParticleShapeSpec, type ParticleTints } from './shapes';

export interface ParticleShapeProps extends Partial<ParticleTints> {
  shape: ParticleShapeSpec;
  /** Canvas height in points; width always fills the parent. */
  height?: number;
  /** Multiplies the particle density (1 matches the original look). */
  density?: number;
  maxParticles?: number;
  /** Scatter radius and push distance in points. Defaults follow the original ratios to the shape's height. */
  radius?: number;
  push?: number;
  padding?: number;
  /** Touch, drag or hover scatters the particles. */
  interactive?: boolean;
  /** Particles fly in from scattered dust the first time the shape appears. */
  assemble?: boolean;
  /** Stops the frame loop, e.g. while the screen is covered. */
  paused?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

const SPRITE = 4;
const spriteRect = Skia.XYWHRect(0, 0, SPRITE, SPRITE);
let spriteImage: ReturnType<typeof Skia.Image.MakeImage> = null;
function sprite() {
  spriteImage ??= Skia.Image.MakeImage({ width: SPRITE, height: SPRITE, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul },
    Skia.Data.fromBytes(new Uint8Array(SPRITE * SPRITE * 4).fill(255)), SPRITE * 4);
  return spriteImage;
}
let versions = 0;

export default function ParticleCanvas({ shape, height = 150, density = 1, maxParticles = 2400, radius, push, padding, interactive = true,
  assemble = true, paused = false, accessibilityLabel, testID, ...tintProps }: ParticleShapeProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const reduced = useReducedMotion();
  const weight = weightOf(shape);
  const typeface = useTypeface(weight ? fontFiles[weight] : null);
  const tints = { ...defaultTints, ...tintProps };
  const n = particleCount(size.width, size.height, density, maxParticles);
  const image = useMemo(sprite, []);
  const sprites = useMemo(() => new Array(n).fill(spriteRect), [n]);
  const transforms = useMemo(() => makeMutable<SkRSXform[]>(Array.from({ length: n }, () => Skia.RSXform(0, 0, -SPRITE, -SPRITE))), [n]);
  const colors = useMemo(() => makeMutable<SkColor[]>(Array.from({ length: n }, () => Skia.Color('transparent'))), [n]);
  const field = useMemo(() => makeMutable<Field>(emptyField()), [n]);
  const pool = useMemo(() => makeMutable<Pool | null>(null), [n]);
  const pointer = useSharedValue<Pointer>({ x: 0, y: 0, active: false });
  const key = JSON.stringify([shape, tints, radius, push, padding]);

  useEffect(() => {
    if (!n || (weight && !typeface)) return;
    const parts = buildParts(shape, typeface, tints);
    pool.value = samplePool(parts, size.width, size.height, {
      count: n, radius, push, version: ++versions,
      padding: padding ?? Math.round(Math.min(size.width, size.height) * 0.08),
    });
  }, [key, typeface, size.width, size.height, n, pool]);

  const tick = useCallback((info: { timeSincePreviousFrame: number | null }) => {
    'worklet';
    const p = pool.value;
    if (!p) return;
    const f = field.value;
    let changed = false;
    if (f.version !== p.version) {
      // Only the very first shape assembles from dust; later shapes morph from where the particles are.
      retarget(f, p, n, Math.random, assemble && f.n === 0, reduced);
      changed = true;
    }
    const moved = step(f, p, pointer.value, info.timeSincePreviousFrame ?? FRAME_MS, Math.random);
    if (!changed && !moved) return;
    transforms.modify(list => {
      'worklet';
      for (let i = 0; i < list.length; i++) {
        if (i < f.n) list[i].set(f.size[i] / SPRITE, 0, f.x[i], f.y[i]);
        else list[i].set(0, 0, -SPRITE, -SPRITE);
      }
      return list;
    });
    colors.modify(list => {
      'worklet';
      for (let i = 0; i < f.n && i < list.length; i++) {
        const source = f.scattered[i] ? p.scatter : p.rest;
        const o = f.part[i] * 4;
        const c = list[i];
        c[0] = source[o]; c[1] = source[o + 1]; c[2] = source[o + 2]; c[3] = source[o + 3];
      }
      return list;
    });
  }, [pool, field, pointer, transforms, colors, n, assemble, reduced]);
  const frame = useFrameCallback(tick, false);
  useEffect(() => { frame.setActive(!paused && n > 0); }, [frame, paused, n, tick]);

  const gesture = useMemo(() => {
    const set = (x: number, y: number, active: boolean) => {
      'worklet';
      pointer.value = { x, y, active };
    };
    const hover = Gesture.Hover().enabled(interactive && !reduced)
      .onBegin(e => { set(e.x, e.y, true); })
      .onUpdate(e => { set(e.x, e.y, true); })
      .onFinalize(() => { set(0, 0, false); });
    const touch = Gesture.Manual().enabled(interactive && !reduced)
      .onTouchesDown(e => { const t = e.allTouches[0]; if (t) set(t.x, t.y, true); })
      .onTouchesMove(e => { const t = e.allTouches[0]; if (t) set(t.x, t.y, true); })
      .onTouchesUp(() => { set(0, 0, false); })
      .onTouchesCancelled(() => { set(0, 0, false); });
    return Gesture.Simultaneous(hover, touch);
  }, [interactive, reduced, pointer]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    if (Math.round(width) !== size.width || Math.round(h) !== size.height) setSize({ width: Math.round(width), height: Math.round(h) });
  };
  return <GestureDetector gesture={gesture}>
    <View testID={testID} onLayout={onLayout} accessible={!!accessibilityLabel} accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel} aria-hidden={!accessibilityLabel} style={{ height, width: '100%' }}>
      {n > 0 && image && <Canvas style={{ flex: 1 }}>
        <Atlas image={image} sprites={sprites} transforms={transforms as SharedValue<SkRSXform[]>} colors={colors as SharedValue<SkColor[]>} colorBlendMode="modulate" />
      </Canvas>}
    </View>
  </GestureDetector>;
}
