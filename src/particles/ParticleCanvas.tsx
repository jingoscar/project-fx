import React, { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Canvas, useTypeface } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { makeMutable, useReducedMotion } from 'react-native-reanimated';
import { particleCount, type Pool } from './engine';
import { ParticleField, useParticleField } from './ParticleField';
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

let versions = 0;

export default function ParticleCanvas({ shape, height = 150, density = 1, maxParticles = 2400, radius, push, padding, interactive = true,
  assemble = true, paused = false, accessibilityLabel, testID, ...tintProps }: ParticleShapeProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const reduced = useReducedMotion();
  const weight = weightOf(shape);
  const typeface = useTypeface(weight ? fontFiles[weight] : null);
  const tints = { ...defaultTints, ...tintProps };
  const n = particleCount(size.width, size.height, density, maxParticles);
  const pool = useMemo(() => makeMutable<Pool | null>(null), [n]);
  const scene = useParticleField(pool, n, assemble, paused);
  const { pointer } = scene;
  const key = JSON.stringify([shape, tints, radius, push, padding]);

  useEffect(() => {
    if (!n || (weight && !typeface)) return;
    const parts = buildParts(shape, typeface, tints);
    pool.value = samplePool(parts, size.width, size.height, {
      count: n, radius, push, version: ++versions,
      padding: padding ?? Math.round(Math.min(size.width, size.height) * 0.08),
    });
  }, [key, typeface, size.width, size.height, n, pool]);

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
      {n > 0 && <Canvas style={{ flex: 1 }}>
        <ParticleField scene={scene} />
      </Canvas>}
    </View>
  </GestureDetector>;
}
