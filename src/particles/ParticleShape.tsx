import React from 'react';
import ParticleCanvas, { type ParticleShapeProps } from './ParticleCanvas';
import { Decorative } from './Decorative';

export function ParticleShape(props: ParticleShapeProps) {
  return <Decorative height={props.height ?? 150}><ParticleCanvas {...props} /></Decorative>;
}
export type { ParticleShapeProps } from './ParticleCanvas';
