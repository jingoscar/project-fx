import React from 'react';
import { View } from 'react-native';
import { currencyFlags, type Currency } from '../domain';
import { flags } from '../data/flags';
import type { CountryCode } from '../data/world';
import { useTheme } from '../ui';

// Wise style: a flat circle with a 1px neutral ring so white-edged flags keep their shape; no shading or shadow.
export function Flag({ code, size = 28 }: { code: Currency | CountryCode; size?: number }) {
  const { c } = useTheme();
  const FlagImage = flags[(currencyFlags as Record<string, string>)[code] ?? code];
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: size / 2, pointerEvents: 'none', boxShadow: `0 0 0 1px ${c.line}` }}>
    <FlagImage size={size} />
  </View>;
}
