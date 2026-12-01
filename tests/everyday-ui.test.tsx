import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expenseSchema, formatDay, prefsSchema, type Expense, type Preferences } from '../src/domain';

const mocks = vi.hoisted(() => ({
  model: {} as Record<string, unknown>, navigate: vi.fn(), update: vi.fn(), back: vi.fn(), pick: vi.fn(), keep: vi.fn(), drop: vi.fn(), reveal: false,
}));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable' }));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  const chain: Record<string, unknown> = {};
  for (const key of ['duration', 'easing', 'delay', 'withInitialValues']) chain[key] = () => chain;
  return {
    default: { View: 'AnimatedView' }, Easing: { bezier: () => (t: number) => t }, ReduceMotion: { Never: 'never' },
    FadeIn: chain, FadeInLeft: chain, FadeInRight: chain, FadeInUp: chain, useReducedMotion: () => true,
    useAnimatedStyle: (read: () => object) => read(),
    useSharedValue<T,>(initial: T) {
      const value = useRef(initial);
      return useRef({ get: () => value.current, set: (next: T) => { value.current = next; } }).current;
    },
    withSpring: (to: unknown) => to,
    withTiming: (to: unknown, _config: unknown, done?: (finished: boolean) => void) => { done?.(true); return to; },
  };
});
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args) }));
vi.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = {};
  for (const key of ['activeOffsetX', 'failOffsetY', 'maxPointers', 'onUpdate', 'onEnd']) chain[key] = () => chain;
  return { GestureDetector: 'GestureDetector', Gesture: { Pan: () => chain } };
});
vi.mock('../modules/travel-native', () => ({ travelNative: null }));
vi.mock('../src/model', () => ({ useModelContext: () => mocks.model }));
vi.mock('../src/navigation', () => ({ navigation: { navigate: mocks.navigate } }));
vi.mock('../src/components/CurrencyPicker', () => ({ CurrencyPicker: 'CurrencyPicker' }));
vi.mock('../src/components/ExpenseRow', () => ({ ExpenseRow: 'ExpenseRow' }));
vi.mock('../src/screens/Piggy', () => ({ PiggySection: 'PiggySection' }));
vi.mock('../src/screens/EverydaySetup', () => ({ EverydayCard: 'EverydayCard', EverydaySetupScreen: 'EverydaySetupScreen', takeReveal: () => mocks.reveal }));
vi.mock('../src/components/Scenes', () => ({ BackgroundPicker: 'BackgroundPicker', sceneTint: () => undefined,
  backdrop: (value: string | null, preview?: string | null) => preview ? { image: preview } : value ? { art: 'art' } : {} }));
vi.mock('../src/services/backgrounds', () => ({ pickBackground: mocks.pick, keepBackground: mocks.keep, dropBackground: mocks.drop }));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Badge: 'Badge', Button: 'Button', Card: 'Card', Chip: 'Chip', EASE_OUT: 'ease', Field: 'Field', Group: 'Group',
  Hero: 'Hero', Icon: 'Icon', Label: 'Label', Meter: 'Meter', Page: 'Page', PendingStatus: 'PendingStatus', Press: 'Press', Segmented: 'Segmented',
  T: 'Text', Toggle: 'Toggle', haptic() {},
  categoryColors: { Food: '#FF9500', Transport: '#007AFF', Stay: '#5856D6', Experiences: '#FF2D55', Shopping: '#34C759', Other: '#8E8E93' },
  categorySymbols: { Food: 'fork.knife', Transport: 'tram.fill', Stay: 'bed.double.fill', Experiences: 'sparkles', Shopping: 'bag.fill', Other: 'square' },
  useTheme: () => ({ c: { danger: 'red', accent: '#0055E8', fill: 'grey', ink: 'black', muted: 'grey', warning: 'orange' },
    s: new Proxy({}, { get: () => ({}) }) }),
}));
import { EverydayBackgroundScreen, EverydayLedger } from '../src/screens/Everyday';
import { Button, Chip, Field, Hero, PendingStatus, Press, Segmented } from '../src/ui';
import { ExpenseRow } from '../src/components/ExpenseRow';
import { EverydayCard } from '../src/screens/EverydaySetup';

let tree: ReactTestRenderer;
let n = 0;
const expense = (patch: Partial<Expense>): Expense => expenseSchema.parse({
  kind: 'expense', id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, revision: 1, deleted: false, tripId: null,
  amount: '1000', currency: 'SGD', homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Food',
  name: '', note: '', date: '2026-11-02', occurredAt: '2026-11-02T10:00:00Z', timezone: 'Asia/Singapore', ...patch,
});
const records = [
  expense({ date: '2026-11-02', homeAmount: '3000', name: 'Market' }),
  expense({ date: '2026-11-10', homeAmount: '2000', name: 'Store', category: 'Shopping', review: true }),
  expense({ date: '2026-10-03', homeAmount: '1500', name: 'Netflix', repeat: true }),
  expense({ date: '2026-10-09', homeAmount: '1000', category: 'Transport' }),
  expense({ date: '2026-11-04', homeAmount: '99900', tripId: '00000000-0000-4000-8000-999999999999' }),
];
const prefs = (patch: Partial<Preferences['everyday']> = {}) => prefsSchema.parse({ home: 'SGD',
  everyday: { setup: true, cycle: 1, budget: '10000', budgetCurrency: 'SGD', categories: [], ...patch } });
const text = () => JSON.stringify(tree.toJSON());
const press = (label: string) => tree.root.findAll(node => node.type === Press && node.props.accessibilityLabel === label)[0];
const button = (title: string) => tree.root.findAllByType(Button).find(node => node.props.title === title)!;
const rows = () => tree.root.findAllByType(ExpenseRow).map(node => (node.props.expense as Expense).name || node.props.expense.category);
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 10, 12));
  mocks.model = { everyday: 'open', records, preferences: prefs(), updatePreferences: mocks.update };
  mocks.update.mockResolvedValue(undefined);
  mocks.reveal = false;
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Everyday access', () => {
  it('shows a Pro preview without any real data for free users, and waits while the purchase is checked', async () => {
    mocks.model.everyday = 'locked';
    await act(() => { tree = create(<EverydayLedger />); });
    expect(text()).not.toContain('SGD');
    await act(() => button('Unlock Everyday').props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('Pro', { reason: 'everyday' });
    await act(() => tree.unmount());
    mocks.model.everyday = 'checking';
    await act(() => { tree = create(<EverydayLedger />); });
    expect(tree.root.findAllByType(PendingStatus)).toHaveLength(1);
  });
  it('invites Pro users who have not set up Everyday into the setup journey', async () => {
    mocks.model.preferences = prefs({ setup: false });
    await act(() => { tree = create(<EverydayLedger />); });
    expect(rows()).toEqual([]);
    expect(tree.root.findByType(EverydayCard).props.built).toBe(0);
    await act(() => button('Set up Everyday').props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('EverydaySetup');
  });
  it('settles the hero in only on the first visit after setup', async () => {
    mocks.reveal = true;
    await act(() => { tree = create(<EverydayLedger />); });
    const wrapper = () => tree.root.findAllByType(Hero)[0].parent!;
    expect(wrapper().props.entering).toBeTruthy();
    await act(() => tree.unmount());
    mocks.reveal = false;
    await act(() => { tree = create(<EverydayLedger />); });
    expect(wrapper().props.entering).toBeUndefined();
  });
});

describe('Everyday ledger', () => {
  it('totals this month, compares with the same point last month and shows the budget', async () => {
    await act(() => { tree = create(<EverydayLedger />); });
    expect(text()).toContain('November 2026');
    expect(text()).toContain('SGD 50.00');
    expect(text()).toContain('SGD 25.00 more than this point last month');
    expect(text()).toContain('SGD 50.00 left of SGD 100.00');
    expect(rows()).toEqual(['Store', 'Market']);
    expect(press('Next month').props.disabled).toBe(true);
  });
  it('steps back a month, keeping the hero, list and comparison on that month', async () => {
    await act(() => { tree = create(<EverydayLedger />); });
    await act(() => press('Previous month').props.onPress());
    expect(text()).toContain('October 2026');
    expect(text()).toContain('SGD 25.00');
    expect(rows()).toEqual(['Transport', 'Netflix']);
    expect(text()).not.toContain('Coming up');
    expect(press('Previous month').props.disabled).toBe(true);
    await act(() => press('Next month').props.onPress());
    expect(text()).toContain('November 2026');
  });
  it('filters by a tapped day, a category or the purchases to check, and clears each filter', async () => {
    await act(() => { tree = create(<EverydayLedger />); });
    const chart = tree.root.findByProps({ accessibilityLabel: 'Daily spending' });
    await act(() => chart.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    await act(() => chart.props.onPress({ nativeEvent: { locationX: 15 } }));
    expect(rows()).toEqual(['Market']);
    await act(() => chart.props.onPress({ nativeEvent: { locationX: 290 } }));
    expect(rows()).toEqual(['Market']);
    await act(() => chart.props.onPress({ nativeEvent: { locationX: 15 } }));
    expect(rows()).toEqual(['Store', 'Market']);
    await act(() => tree.root.findAll(node => node.type === Press && String(node.props.accessibilityLabel).startsWith('Shopping'))[0].props.onPress());
    expect(rows()).toEqual(['Store']);
    await act(() => tree.root.findAllByType(Chip).find(node => node.props.title === 'Shopping')!.props.onPress());
    expect(rows()).toEqual(['Store', 'Market']);
    await act(() => press('1 purchase to check').props.onPress());
    expect(rows()).toEqual(['Store']);
  });
  it('lists repeating purchases that are due this month and leaves trips and other currencies out of the total', async () => {
    await act(() => { tree = create(<EverydayLedger />); });
    expect(text()).toContain('Coming up');
    expect(text()).toContain(`Expected ${formatDay('2026-11-03')}`);
    await act(() => tree.root.findAll(node => node.type === Press && String(node.props.accessibilityLabel).startsWith('Netflix'))[0].props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('ExpenseEdit', { id: records[2].id });
    expect(text()).not.toContain('999.00');
  });
  it('labels payday periods by their dates', async () => {
    mocks.model.preferences = prefs({ cycle: 25 });
    await act(() => { tree = create(<EverydayLedger />); });
    expect(text()).toMatch(/25 Oct.*24 Nov|Oct 25.*Nov 24/);
    expect(text()).toContain('Spent this period');
  });
});

describe('Everyday background', () => {
  const screen = () => <EverydayBackgroundScreen navigation={{ goBack: mocks.back } as never} route={{ key: 'bg', name: 'EverydayBackground' } as never} />;
  it('previews and saves a scene, keeping the other Everyday settings', async () => {
    await act(() => { tree = create(screen()); });
    const picker = tree.root.findByType('BackgroundPicker' as never);
    await act(() => picker.props.onChange('scene:beach'));
    expect(tree.root.findAllByType(Hero)[0].props.art).toBe('art');
    await act(() => button('Use this background').props.onPress());
    expect(mocks.update).toHaveBeenCalledWith({ everyday: { ...prefs().everyday, background: 'scene:beach' } });
    expect(mocks.drop).not.toHaveBeenCalled();
    expect(mocks.back).toHaveBeenCalledOnce();
  });
  it('copies a picked photo first and removes the replaced photo only after saving', async () => {
    mocks.model.preferences = prefs({ background: 'everyday-1.jpg' });
    mocks.pick.mockResolvedValue('file:///tmp/picked.jpg');
    mocks.keep.mockResolvedValue('everyday-2.jpg');
    await act(() => { tree = create(screen()); });
    await act(async () => { tree.root.findByType('BackgroundPicker' as never).props.onPhoto(); });
    expect(tree.root.findAllByType(Hero)[0].props.image).toBe('file:///tmp/picked.jpg');
    await act(() => button('Use this background').props.onPress());
    expect(mocks.keep).toHaveBeenCalledWith('everyday', 'file:///tmp/picked.jpg');
    expect(mocks.update).toHaveBeenCalledWith({ everyday: expect.objectContaining({ background: 'everyday-2.jpg' }) });
    expect(mocks.drop).toHaveBeenCalledWith('everyday-1.jpg');
    expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(mocks.drop.mock.invocationCallOrder[0]);
  });
});
