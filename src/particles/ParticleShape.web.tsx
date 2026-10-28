import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { report } from '../errors';
import type { ParticleShapeProps } from './ParticleCanvas';
import { Decorative } from './Decorative';

// CanvasKit (WebAssembly) must be ready before any Skia module is evaluated, so the canvas is required lazily.
let Canvas: React.ComponentType<ParticleShapeProps> | null = null;
let loading: Promise<void> | null = null;
function load() {
  loading ??= LoadSkiaWeb({ locateFile: (file: string) => `/${file}` }).then(() => {
    Canvas = require('./ParticleCanvas').default;
  });
  return loading;
}
export function ParticleShape(props: ParticleShapeProps) {
  const [ready, setReady] = useState(Canvas !== null);
  useEffect(() => {
    let active = true;
    if (!Canvas) load().then(() => { if (active) setReady(true); }, error => { loading = null; report(error, 'app'); });
    return () => { active = false; };
  }, []);
  if (!ready || !Canvas) return <View style={{ height: props.height ?? 150, width: '100%' }} aria-hidden />;
  return <Decorative height={props.height ?? 150}><Canvas {...props} /></Decorative>;
}
export type { ParticleShapeProps } from './ParticleCanvas';
