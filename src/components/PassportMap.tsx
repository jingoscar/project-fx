import React from 'react';
import type { Trip } from '../domain';
import type { CountryCode } from '../data/world';
import { WorldMap } from './WorldMap';

export interface PassportMapProps {
  visited: [CountryCode, string][];
  planned: CountryCode[];
  trips: Trip[];
}
// The interactive map and its particle transition are iOS-only; other platforms retain their existing map.
export function PassportMap({ visited, planned }: PassportMapProps) {
  return <WorldMap visited={visited} planned={planned} />;
}
