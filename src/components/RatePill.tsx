import React from 'react';
import { Pressable, View } from 'react-native';
import Decimal from 'decimal.js';
import type { Currency, Rate } from '../domain';
import { useModelContext } from '../model';
import { useRate } from '../hooks';
import { navigation } from '../navigation';
import { T, haptic, useTheme } from '../ui';
import { Flag } from './Flag';

export function useActivePair() {
  const model = useModelContext();
  const trip = model.records.find(r => r.kind === 'trip' && r.id === model.preferences.activeTrip && !r.deleted);
  const home = trip?.kind === 'trip' ? trip.home : model.preferences.home;
  const source = model.preferences.source;
  return { source, home, ...useRate(source, home) };
}
export function RatePill({ source, home, rate, message, compact = false }: { source: Currency; home: Currency; rate: Rate | null; message: string; compact?: boolean }) {
  const { s } = useTheme();
  const quote = source === home ? `${home} is your home currency` : rate ? `1 ${source} = ${new Decimal(rate.value).toSignificantDigits(5).toFixed()} ${home}` : `${source} \u2192 ${home}`;
  const detail = rate && source !== home ? `${rate.provider} \u00b7 ${rate.date}` : message;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${quote}. ${detail}`} onPress={() => { haptic('select'); navigation.navigate('Main', { screen: 'Convert' }); }}
    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: compact ? 10 : 14 }}>
    {source === home ? <Flag code={home} /> : <View style={{ width: 34, height: 28 }}>
      <Flag code={source} size={22} />
      <View style={{ position: 'absolute', right: 0, bottom: 0 }}><Flag code={home} size={22} /></View>
    </View>}
    <View style={{ flex: 1 }}>
      <T numberOfLines={1} style={{ fontSize: 15, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{quote}</T>
      {!compact && <T numberOfLines={1} style={[s.muted, { fontSize: 12, lineHeight: 15 }]}>{detail}</T>}
    </View>
  </Pressable>;
}
