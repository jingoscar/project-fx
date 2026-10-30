import React, { memo } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { countries, countryCodes, mapSize, unclaimedLand, type CountryCode } from '../data/world';

const land = 'rgba(255,255,255,0.13)';
// ~250 static paths: drawn once and memoised, so highlighting visited countries never re-renders the base layer.
const BaseLayer = memo(function BaseLayer() {
  return <G>
    <Path d={unclaimedLand} fill={land} />
    {countryCodes.map(code => countries[code].path ? <Path key={code} d={countries[code].path!} fill={land} /> : null)}
  </G>;
});
// Visited countries fill with their trip's tint; planned ones are outlined. Tiny states get a pin so they stay visible.
export function WorldMap({ visited, planned = [], height = 170 }: { visited: [CountryCode, string][]; planned?: CountryCode[]; height?: number }) {
  return <Svg width="100%" height={height} viewBox={`0 0 ${mapSize.width} ${mapSize.height}`} preserveAspectRatio="xMidYMid meet"
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <BaseLayer />
    {planned.map(code => countries[code].path && !countries[code].tiny
      ? <Path key={`p${code}`} d={countries[code].path!} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={1.2} strokeDasharray="3 2" />
      : <Circle key={`p${code}`} cx={countries[code].pin[0]} cy={countries[code].pin[1]} r={5} fill="none" stroke="#fff" strokeWidth={1.4} />)}
    {visited.map(([code, color]) => countries[code].path && !countries[code].tiny
      ? <Path key={code} d={countries[code].path!} fill={color} stroke="rgba(255,255,255,0.9)" strokeWidth={0.6} />
      : <Circle key={code} cx={countries[code].pin[0]} cy={countries[code].pin[1]} r={6} fill={color} stroke="#fff" strokeWidth={1.4} />)}
  </Svg>;
}
