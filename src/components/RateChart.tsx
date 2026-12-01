import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { formatDay, type Currency } from '../domain';
import { report, type Issue } from '../errors';
import { fetchHistory, type RatePoint } from '../services/rates';
import { Button, Card, Label, Segmented, T, haptic, useSvgId, useTheme } from '../ui';

type Range = '30' | '182' | '365';
const ranges: { value: Range; title: string; span: string }[] = [{ value: '30', title: '1M', span: '1 month' }, { value: '182', title: '6M', span: '6 months' }, { value: '365', title: '1Y', span: '1 year' }];
const HEIGHT = 120;
const figure = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 5 });

export function RateChart({ source, home }: { source: Currency; home: Currency }) {
  const { c, s } = useTheme();
  const gradient = useSvgId();
  const [range, setRange] = useState<Range>('30');
  const [data, setData] = useState<{ key: string; range: Range; points: RatePoint[] } | null>(null);
  const [request, setRequest] = useState<{ key: string; loading: boolean; error: Issue | null } | null>(null);
  const [revision, setRevision] = useState(0);
  const [width, setWidth] = useState(0);
  const [selection, setSelection] = useState<{ data: typeof data; index: number } | null>(null);
  const key = `${source}/${home}/${range}`;
  useEffect(() => {
    let active = true;
    setSelection(null);
    setRequest({ key, loading: true, error: null });
    fetchHistory(source, home, Number(range)).then(points => {
      if (active) { setData({ key, range, points }); setRequest({ key, loading: false, error: null }); }
    }).catch(e => {
      const error = report(e, 'rates');
      if (active) setRequest({ key, loading: false, error });
    });
    return () => { active = false; };
  }, [key, revision]);
  // While another range loads, the previous line for the same pair stays up, dimmed.
  const points = data?.key.startsWith(`${source}/${home}/`) ? data.points : [];
  const loading = request?.key !== key || request.loading;
  const error = request?.key === key ? request.error : null;
  const index = selection?.data === data && points[selection.index] ? selection.index : null;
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
  // Small rates read per 10, 100 or 1,000 units, matching the headline above the chart.
  let unit = 1;
  while (values.length && values[values.length - 1] * unit < 1 && unit < 1e6) unit *= 10;
  const per = `${unit === 1 ? '' : `${figure.format(unit)} `}${source}`;
  const scaled = (v: number) => figure.format(v * unit);
  const percent = `${change >= 0 ? '+' : '\u2212'}${Math.abs(change).toFixed(2)}%`;
  const pick = (locationX: number) => {
    const next = Math.max(0, Math.min(points.length - 1, Math.round((locationX / width) * (points.length - 1))));
    if (next !== index) setSelection({ data, index: next });
  };
  return <Card style={{ gap: 12 }}>
    <Label>Rate history</Label>
    {points.length > 1 && shown && first ? <View style={{ gap: 2 }}>
      {/* At rest: the change over the range. While scrubbing: that day's rate. */}
      <T style={[s.subtitle, { fontVariant: ['tabular-nums'] }]}>{index !== null ? `${per} = ${scaled(shown.rate)} ${home}` : `${percent} in ${ranges.find(r => r.value === data!.range)!.span}`}</T>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{index !== null ? `${formatDay(shown.date)} \u00b7 ${percent} since ${formatDay(first.date)}` : `${home} per ${per}, ${formatDay(first.date)} to ${formatDay(shown.date)}`}</T>
    </View> : null}
    <View style={{ height: HEIGHT, opacity: ready && data?.key !== key ? 0.45 : 1 }} onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => ready} onMoveShouldSetResponder={() => ready} onResponderTerminationRequest={() => false}
      onResponderGrant={e => { haptic('select'); pick(e.nativeEvent.locationX); }} onResponderMove={e => pick(e.nativeEvent.locationX)}
      onResponderRelease={() => setSelection(null)} onResponderTerminate={() => setSelection(null)}
      accessible accessibilityRole="image" aria-busy={loading}
      accessibilityLabel={ready ? `${source} to ${home} rate history, ${ranges.find(r => r.value === data?.range)?.span}. ${home} per ${per}. Low ${scaled(min)}, high ${scaled(max)}, latest ${scaled(values[values.length - 1])}, ${percent}.` : 'Rate history'}>
      {ready ? <View>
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
      </View> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {loading && <ActivityIndicator color={c.accent} />}
        <T style={s.muted}>{loading ? 'Loading history\u2026' : error ? 'History unavailable.' : 'Not enough observations for this period.'}</T>
      </View>}
    </View>
    {loading && ready && <View style={[s.row, { justifyContent: 'flex-start' }]}><ActivityIndicator size="small" color={c.accent} /><T accessibilityLiveRegion="polite" style={s.muted}>{'Updating history\u2026 Showing the previous period.'}</T></View>}
    {error && <View style={{ gap: 8 }}><T accessibilityRole="alert" style={s.muted}>{error.title}. {error.message}{ready ? ' Showing the previous period.' : ''}</T>
      {error.retryable && <Button secondary title="Retry history" onPress={() => setRevision(n => n + 1)} />}</View>}
    {ready && <View style={s.row}>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>Low {scaled(min)}</T>
      <T style={[s.small, { color: c.muted, fontVariant: ['tabular-nums'] }]}>High {scaled(max)}</T>
    </View>}
    <Segmented options={ranges} value={range} onChange={setRange} />
  </Card>;
}
