import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { formatDay, type Currency } from '../domain';
import { report } from '../errors';
import { fetchHistory, type RatePoint } from '../services/rates';
import { Card, Label, Segmented, T, haptic, useSvgId, useTheme } from '../ui';

type Range = '30' | '182' | '365';
const ranges: { value: Range; title: string }[] = [{ value: '30', title: '1M' }, { value: '182', title: '6M' }, { value: '365', title: '1Y' }];
const HEIGHT = 120;
const figure = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 5 });

export function RateChart({ source, home }: { source: Currency; home: Currency }) {
  const { c, s } = useTheme();
  const gradient = useSvgId();
  const [range, setRange] = useState<Range>('30');
  const [data, setData] = useState<{ key: string; points: RatePoint[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const key = `${source}/${home}/${range}`;
  useEffect(() => {
    let active = true;
    setFailed(false);
    fetchHistory(source, home, Number(range)).then(points => { if (active) setData({ key, points }); })
      .catch(e => { report(e, 'rates'); if (active) setFailed(true); });
    return () => { active = false; };
  }, [key]);
  // While another range loads, the previous line for the same pair stays up, dimmed.
  const points = data?.key.startsWith(`${source}/${home}/`) ? data.points : [];
  const ready = points.length > 1 && width > 0;
  const values = points.map(p => p.rate);
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || max * 0.01 || 1;
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * width;
  const y = (v: number) => 6 + (1 - (v - min) / span) * (HEIGHT - 12);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.rate).toFixed(1)}`).join('');
  const first = points[0];
  const shown = index !== null ? points[index] : points[points.length - 1];
  const change = first && shown ? (shown.rate / first.rate - 1) * 100 : 0;
  const pick = (locationX: number) => {
    const next = Math.max(0, Math.min(points.length - 1, Math.round((locationX / width) * (points.length - 1))));
    if (next !== index) setIndex(next);
  };
  return <Card style={{ gap: 12 }}>
    <Label>Rate history</Label>
    {shown && first ? <View style={{ gap: 2 }}>
      <T style={[s.subtitle, { fontVariant: ['tabular-nums'] }]}>{`1 ${source} = ${figure.format(shown.rate)} ${home}`}</T>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{`${formatDay(shown.date)} \u00b7 ${change >= 0 ? '+' : '\u2212'}${Math.abs(change).toFixed(2)}% since ${formatDay(first.date)}`}</T>
    </View> : null}
    <View style={{ height: HEIGHT, opacity: data?.key === key ? 1 : 0.45 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => ready} onMoveShouldSetResponder={() => ready} onResponderTerminationRequest={() => false}
      onResponderGrant={e => { haptic('select'); pick(e.nativeEvent.locationX); }} onResponderMove={e => pick(e.nativeEvent.locationX)}
      onResponderRelease={() => setIndex(null)} onResponderTerminate={() => setIndex(null)}
      accessible accessibilityRole="image"
      accessibilityLabel={ready ? `${source} to ${home} rate history. Low ${figure.format(min)}, high ${figure.format(max)}, latest ${figure.format(values[values.length - 1])}.` : 'Rate history'}>
      {ready ? <Animated.View key={data!.key} entering={FadeIn.duration(180)}>
        <Svg width={width} height={HEIGHT}>
          <Defs><LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.accent} stopOpacity={0.22} /><Stop offset="1" stopColor={c.accent} stopOpacity={0} />
          </LinearGradient></Defs>
          <Path d={`${line}L${width} ${HEIGHT}L0 ${HEIGHT}Z`} fill={`url(#${gradient})`} />
          <Path d={line} fill="none" stroke={c.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {index !== null && <>
            <Line x1={x(index)} x2={x(index)} y1={0} y2={HEIGHT} stroke={c.muted} strokeWidth={1} strokeDasharray="3 3" />
            <Circle cx={x(index)} cy={y(points[index].rate)} r={5} fill={c.accent} stroke={c.solid} strokeWidth={2} />
          </>}
        </Svg>
      </Animated.View> : <T style={[s.small, { color: c.muted, textAlign: 'center', lineHeight: HEIGHT }]}>{failed ? 'History needs a connection.' : 'Loading history\u2026'}</T>}
    </View>
    {ready && <View style={s.row}>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>Low {figure.format(min)}</T>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>High {figure.format(max)}</T>
    </View>}
    <Segmented options={ranges} value={range} onChange={setRange} />
  </Card>;
}
