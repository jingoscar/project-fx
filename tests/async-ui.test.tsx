import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Rate } from '../src/domain';
import { ActivityIndicator } from 'react-native';
import { Circle } from 'react-native-svg';
import { Button, Segmented } from '../src/ui';

const rates = vi.hoisted(() => ({ fetchHistory: vi.fn(), fetchRate: vi.fn(), cachedRate: vi.fn() }));
const alerts = vi.hoisted(() => ({ listAlerts: vi.fn(), setAlert: vi.fn(), alertsAvailable: true }));
vi.mock('../src/services/rates', () => rates);
vi.mock('../src/services/alerts', () => alerts);
vi.mock('../src/model', () => ({ useModelContext: () => ({ setNotice: vi.fn() }) }));
vi.mock('../src/navigation', () => ({ navigation: { dispatch: vi.fn() } }));
vi.mock('../src/components/CurrencyPicker', () => ({ CurrencyPicker: 'CurrencyPicker' }));
vi.mock('../src/components/ScreenHeader', () => ({ ScreenHeader: 'ScreenHeader' }));
vi.mock('@react-navigation/native', async () => {
  const { useEffect } = await import('react');
  return { useFocusEffect: (effect: () => (() => void) | void) => useEffect(effect, [effect]), StackActions: { popTo: vi.fn(), push: vi.fn() } };
});
vi.mock('react-native', () => ({
  View: 'View', ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', Alert: { alert: vi.fn() },
  AppState: { addEventListener: () => ({ remove() {} }) },
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', Defs: 'Defs', Line: 'Line', LinearGradient: 'LinearGradient', Path: 'Path', Stop: 'Stop',
}));
vi.mock('../src/ui', () => ({
  Card: 'Card', Label: 'Label', Segmented: 'Segmented', T: 'Text', Button: 'Button', haptic() {},
  Badge: 'Badge', Field: 'Field', Group: 'Group', Icon: 'Icon', ListRow: 'ListRow', Page: 'Page',
  Press: 'Press', Sheet: 'Sheet', Title: 'Title', TrendMark: 'TrendMark', ActionError: 'ActionError', PendingStatus: 'PendingStatus',
  useSvgId: () => 'gradient',
  useTheme: () => ({ c: { accent: 'blue', muted: 'gray', solid: 'white' }, s: { small: {}, subtitle: {}, muted: {}, row: {} } }),
}));
import { RateChart } from '../src/components/RateChart';
import { RatesScreen } from '../src/screens/Rates';
import { CurrencyPicker } from '../src/components/CurrencyPicker';
import { useRate } from '../src/hooks';
import { useAction } from '../src/useAction';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const points = (count: number) => Array.from({ length: count }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, rate: i + 1 }));
let tree: ReactTestRenderer;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('__DEV__', false);
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.unstubAllGlobals(); });
const text = () => JSON.stringify(tree.toJSON());
async function chart() {
  await act(() => { tree = create(<RateChart source="SGD" home="JPY" />); });
  await act(() => tree.root.findAll(node => !!node.props.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: 200 } } }));
}
describe('rate history request states', () => {
  it('shows pending feedback and keeps old statistics labelled with their own period', async () => {
    rates.fetchHistory.mockResolvedValueOnce(points(3));
    await chart();
    const next = deferred<ReturnType<typeof points>>();
    rates.fetchHistory.mockReturnValueOnce(next.promise);
    await act(() => tree.root.findByType(Segmented).props.onChange('365'));
    expect(text()).toContain('in 1 month');
    expect(text()).not.toContain('in 1 year');
    expect(text()).toContain('Updating history\u2026 Showing the previous period.');
    expect(tree.root.findAll(node => node.props['aria-busy'] === true)).toHaveLength(1);
    await act(() => next.resolve(points(4)));
    expect(text()).toContain('in 1 year');
    expect(text()).not.toContain('Updating history');
  });
  it('ignores a superseded response and safely replaces data during a scrub', async () => {
    rates.fetchHistory.mockResolvedValueOnce(points(6));
    await chart();
    const older = deferred<ReturnType<typeof points>>(), latest = deferred<ReturnType<typeof points>>();
    rates.fetchHistory.mockReturnValueOnce(older.promise).mockReturnValueOnce(latest.promise);
    await act(() => tree.root.findByType(Segmented).props.onChange('182'));
    await act(() => tree.root.findByType(Segmented).props.onChange('365'));
    await act(() => tree.root.findAll(node => !!node.props.onResponderGrant)[0].props.onResponderGrant({ nativeEvent: { locationX: 200 } }));
    expect(tree.root.findAllByType(Circle)).toHaveLength(1);
    await act(() => latest.resolve(points(2)));
    expect(tree.root.findAllByType(Circle)).toHaveLength(0);
    await act(() => older.resolve(points(5)));
    expect(text()).toContain('in 1 year');
    expect(text()).not.toContain('in 6 months');
  });
  it.each([0, 1])('finishes loading for %i observations', async count => {
    rates.fetchHistory.mockResolvedValueOnce(points(count));
    await chart();
    expect(text()).toContain('Not enough observations');
    expect(text()).not.toContain('Loading history');
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  });
  it('shows refresh failure alongside cached data and retries the selected request', async () => {
    rates.fetchHistory.mockResolvedValueOnce(points(3));
    await chart();
    rates.fetchHistory.mockRejectedValueOnce(new Error('Network request failed'));
    await act(() => tree.root.findByType(Segmented).props.onChange('365'));
    expect(text()).toContain('offline');
    expect(text()).toContain('in 1 month');
    rates.fetchHistory.mockResolvedValueOnce(points(4));
    await act(() => tree.root.findByType(Button).props.onPress());
    expect(rates.fetchHistory).toHaveBeenLastCalledWith('SGD', 'JPY', 365);
    expect(text()).toContain('in 1 year');
    expect(text()).not.toContain('Retry history');
  });
});
describe('quote identity and scoped actions', () => {
  it('does not show pending feedback for synchronous local actions', async () => {
    let action!: ReturnType<typeof useAction>;
    const seen: boolean[] = [];
    function Probe() { action = useAction(); seen.push(action.pending); return null; }
    await act(() => { tree = create(<Probe />); });
    await act(() => action.run(() => undefined));
    expect(seen).not.toContain(true);
  });
  it('never presents the previous requested date as the newly selected date', async () => {
    const old: Rate = { source: 'SGD', home: 'JPY', date: '2026-10-01', fetchedAt: new Date().toISOString(), value: '100', provider: 'Frankfurter' };
    rates.cachedRate.mockResolvedValueOnce(old);
    const seen: { date: string; rate: Rate | null }[] = [];
    function Probe({ date }: { date: string }) {
      const { rate } = useRate('SGD', 'JPY', date);
      seen.push({ date, rate });
      return null;
    }
    await act(() => { tree = create(<Probe date="2026-10-01" />); });
    const next = deferred<Rate | null>();
    rates.cachedRate.mockReturnValueOnce(next.promise);
    await act(() => tree.update(<Probe date="2026-10-02" />));
    expect(seen.filter(s => s.date === '2026-10-02').every(s => s.rate === null)).toBe(true);
    await act(() => next.resolve({ ...old, date: '2026-10-02', value: '101' }));
    expect(seen.at(-1)?.rate?.value).toBe('101');
  });
  describe('saved alert identity', () => {
    it('does not reuse an old pair alert while loading another pair, or fetch a quote for a hidden preview', async () => {
      rates.cachedRate.mockResolvedValue(null);
      rates.fetchRate.mockImplementation(async (source: string, home: string) => ({
        source, home, value: '100', provider: 'Manual', fetchedAt: new Date().toISOString(), date: '2026-10-01',
      }));
      rates.fetchHistory.mockResolvedValue(points(3));
      alerts.listAlerts.mockResolvedValueOnce([{ source: 'SGD', home: 'JPY', frequency: 'daily' }]);
      await act(() => { tree = create(<RatesScreen route={{ key: 'Rates', name: 'Rates', params: { source: 'SGD', home: 'JPY' } }} />); });
      expect(text()).toContain('Daily alert on');
      const next = deferred<[]>();
      alerts.listAlerts.mockReturnValueOnce(next.promise);
      await act(() => tree.root.findAllByType(CurrencyPicker)[0].props.onChange('USD'));
      expect(text()).not.toContain('Daily alert on');
      expect(text()).toContain('Checking saved alerts');
      const setup = () => tree.root.findAllByType(Button).find(node => node.props.title === 'Set up rate alert')!;
      expect(setup().props.disabled).toBe(true);
      await act(() => next.resolve([]));
      expect(setup().props.disabled).toBe(false);
      const before = rates.cachedRate.mock.calls.length;
      await act(() => setup().props.onPress());
      expect(rates.cachedRate).toHaveBeenCalledTimes(before);
      expect(tree.root.findAllByType(Button).some(node => node.props.title === 'Set daily alert')).toBe(true);
    });
  });
  it('guards repeated calls synchronously and keeps unrelated progress independent', async () => {
    let first!: ReturnType<typeof useAction>, second!: ReturnType<typeof useAction>;
    function Probe() { first = useAction(); second = useAction(); return null; }
    await act(() => { tree = create(<Probe />); });
    const a = deferred<void>(), b = deferred<void>();
    const work = vi.fn(() => a.promise);
    await act(() => { void first.run(work); void first.run(work); void second.run(() => b.promise); });
    expect(work).toHaveBeenCalledTimes(1);
    expect(first.pending && second.pending).toBe(true);
    await act(() => a.resolve());
    expect(first.pending).toBe(false);
    expect(second.pending).toBe(true);
    await act(() => b.reject(new Error('Network request failed')));
    expect(second.pending).toBe(false);
    expect(second.error?.kind).toBe('offline');
  });
});
