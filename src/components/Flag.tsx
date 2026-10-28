import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import type { Currency } from '../domain';
import { flags } from '../data/flags';
import type { CountryCode } from '../data/world';
import { useSvgId, useTheme } from '../ui';

const currencyFlags: Record<Currency, CountryCode | 'eu'> = {
  SGD: 'sg', JPY: 'jp', USD: 'us', EUR: 'eu', GBP: 'gb', AUD: 'au', THB: 'th', MYR: 'my', IDR: 'id', KRW: 'kr', TWD: 'tw',
  HKD: 'hk', CNY: 'cn', VND: 'vn', CAD: 'ca', CHF: 'ch', NZD: 'nz', INR: 'in', PHP: 'ph', AED: 'ae', SAR: 'sa', KWD: 'kw',
  BHD: 'bh', SEK: 'se', NOK: 'no', DKK: 'dk', PLN: 'pl', CZK: 'cz', HUF: 'hu', TRY: 'tr', MXN: 'mx', BRL: 'br', ZAR: 'za',
};

export function Flag({ code, size = 28 }: { code: Currency | CountryCode; size?: number }) {
  const { dark } = useTheme();
  const id = useSvgId();
  const FlagImage = flags[(currencyFlags as Record<string, string>)[code] ?? code];
  const r = size / 2;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: r, pointerEvents: 'none', boxShadow: `0 1px ${size > 20 ? 3 : 2}px rgba(0,0,0,${dark ? 0.5 : 0.22})` }}>
    <FlagImage size={size} />
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id={`${id}s`} cx="50%" cy="50%" r="50%">
          <Stop offset={0.55} stopColor="#000" stopOpacity={0} /><Stop offset={1} stopColor="#000" stopOpacity={0.22} />
        </RadialGradient>
        <RadialGradient id={`${id}h`} cx="35%" cy="22%" r="58%">
          <Stop offset={0} stopColor="#fff" stopOpacity={0.55} /><Stop offset={1} stopColor="#fff" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={r} cy={r} r={r} fill={`url(#${id}s)`} />
      <Circle cx={r} cy={r} r={r} fill={`url(#${id}h)`} />
      <Circle cx={r} cy={r} r={r - 0.25} fill="none" stroke={dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.12)'} strokeWidth={0.5} />
    </Svg>
  </View>;
}
