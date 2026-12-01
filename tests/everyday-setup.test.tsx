import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prefsSchema, type Preferences } from '../src/domain';

const mocks = vi.hoisted(() => ({
  model: {} as Record<string, unknown>, navigate: vi.fn(), update: vi.fn(), back: vi.fn(), pick: vi.fn(), keep: vi.fn(), drop: vi.fn(),
  reduced: true, native: null as null | { requestNotifications: () => Promise<boolean> },
}));
vi.mock('react-native', () => ({ View: 'View', ScrollView: 'ScrollView' }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34 }) }));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  const chain: Record<string, unknown> = {};
  for (const key of ['duration', 'easing', 'delay']) chain[key] = () => chain;
  return {
    default: { View: 'AnimatedView' }, Easing: { bezier: () => (t: number) => t }, ReduceMotion: { Never: 'never' },
    FadeIn: chain, FadeInLeft: chain, FadeInRight: chain, useReducedMotion: () => mocks.reduced,
    useAnimatedStyle: (read: () => object) => read(),
    useSharedValue<T,>(initial: T) {
      const value = useRef(initial);
      return useRef({ get: () => value.current, set: (next: T) => { value.current = next; } }).current;
    },
    withSequence: (...steps: unknown[]) => steps.at(-1), withSpring: (to: unknown) => to, withTiming: (to: unknown) => to,
  };
});
vi.mock('../modules/travel-native', () => ({ get travelNative() { return mocks.native; } }));
vi.mock('../src/model', () => ({ useModelContext: () => mocks.model }));
vi.mock('../src/navigation', () => ({ navigation: { navigate: mocks.navigate } }));
vi.mock('../src/services/backgrounds', () => ({ pickBackground: mocks.pick, keepBackground: mocks.keep, dropBackground: mocks.drop }));
vi.mock('../src/components/CurrencyPicker', () => ({ CurrencyPicker: 'CurrencyPicker' }));
vi.mock('../src/components/Scenes', () => ({ BackgroundPicker: 'BackgroundPicker', sceneTint: () => undefined,
  backdrop: (value: string | null, preview?: string | null) => preview ? { image: preview } : value ? { art: 'art' } : {} }));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Button: 'Button', Chip: 'Chip', DarkSurface: 'DarkSurface', Field: 'Field', Hero: 'Hero', Icon: 'Icon', Meter: 'Meter',
  Press: 'Press', Segmented: 'Segmented', T: 'Text', Toggle: 'Toggle', haptic() {}, enter: () => 'enter', fonts: { semibold: 'Poppins-SemiBold' },
  categoryColors: { Food: '#FF9500', Transport: '#007AFF', Stay: '#5856D6', Experiences: '#FF2D55', Shopping: '#34C759', Other: '#8E8E93' },
  categorySymbols: { Food: 'fork.knife', Transport: 'tram.fill', Stay: 'bed.double.fill', Experiences: 'sparkles', Shopping: 'bag.fill', Other: 'square' },
}));
import { EverydayCard, EverydaySetupScreen, takeReveal } from '../src/screens/EverydaySetup';
import { Button, Chip, Field, Hero, Meter, Press, Segmented, Toggle } from '../src/ui';
import { BackgroundPicker } from '../src/components/Scenes';

let tree: ReactTestRenderer;
const text = () => JSON.stringify(tree.toJSON());
const button = (title: string) => tree.root.findAllByType(Button).find(node => node.props.title === title);
const press = (label: string) => tree.root.findAll(node => node.type === Press && node.props.accessibilityLabel === label)[0];
const card = () => tree.root.findByType(EverydayCard);
const step = (n: number) => expect(text()).toContain(`Step ${n} of 6`);
const prefs = (patch: Partial<Preferences['everyday']> = {}) => prefsSchema.parse({ home: 'SGD', everyday: patch });
const open = async () => {
  await act(() => { tree = create(<EverydaySetupScreen navigation={{ goBack: mocks.back } as never} route={{ key: 'setup', name: 'EverydaySetup' } as never} />); });
};
const next = () => act(() => button('Continue')!.props.onPress());
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 12, 12));
  mocks.reduced = true; mocks.native = null;
  mocks.model = { everyday: 'open', records: [], preferences: prefs(), updatePreferences: mocks.update };
  mocks.update.mockResolvedValue(undefined);
  takeReveal();
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Everyday setup journey', () => {
  it('builds the card one answer at a time and saves every answer together', async () => {
    await open();
    step(1);
    expect(card().props.built).toBe(1);
    await next();
    step(2);
    expect(card().props.built).toBe(2);
    await act(() => tree.root.findByType(Segmented).props.onChange('payday'));
    await act(() => press('Earlier day').props.onPress());
    expect(card().props.cycle).toBe(24);
    await next();
    await act(() => tree.root.findByType(Field).props.onChangeText('300'));
    expect(card().props.budget).toBe('30000');
    await next();
    step(4);
    await act(() => tree.root.findByType(BackgroundPicker).props.onChange('scene:mint'));
    expect(card().props.look).toBe('scene:mint');
    await next();
    expect(tree.root.findByType(Toggle).props.disabled).toBe(true);
    await next();
    step(6);
    expect(card().props.built).toBe(6);
    await act(() => tree.root.findAllByType(Chip).find(node => node.props.title === 'Stay')!.props.onPress());
    await act(() => tree.root.findAllByType(Chip).find(node => node.props.title === 'Food')!.props.onPress());
    expect(card().props.picked).toEqual(['Stay', 'Food']);
    expect(button('Continue')).toBeUndefined();
    await act(() => button('Start tracking')!.props.onPress());
    expect(mocks.update).toHaveBeenCalledWith({ home: 'SGD', autoLog: false,
      everyday: { setup: true, cycle: 24, budget: '30000', budgetCurrency: 'SGD', categories: ['Stay', 'Food'], background: 'scene:mint' } });
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(takeReveal()).toBe(true);
    expect(takeReveal()).toBe(false);
  });
  it('blocks an invalid budget, lets Skip clear it, and keeps answers when going back', async () => {
    await open();
    await next(); await next();
    await act(() => tree.root.findByType(Field).props.onChangeText('0'));
    expect(button('Continue')!.props.disabled).toBe(true);
    expect(text()).toContain('Enter a budget above zero');
    await act(() => button('Skip')!.props.onPress());
    step(4);
    expect(card().props.budget).toBeNull();
    await act(() => button('Back')!.props.onPress());
    step(3);
    expect(tree.root.findByType(Field).props.value).toBe('');
    expect(button('Skip')).toBeTruthy();
    await act(() => button('Back')!.props.onPress());
    expect(button('Skip')).toBeUndefined();
  });
  it('copies a chosen photo only on finish and removes the replaced photo afterwards', async () => {
    mocks.model.preferences = prefs({ setup: true, background: 'everyday-1.jpg' });
    mocks.pick.mockResolvedValue('file:///tmp/new.jpg');
    mocks.keep.mockResolvedValue('everyday-2.jpg');
    await open();
    expect(card().props.built).toBe(6);
    for (let i = 0; i < 3; i++) await next();
    await act(async () => { tree.root.findByType(BackgroundPicker).props.onPhoto(); });
    expect(card().props.preview).toBe('file:///tmp/new.jpg');
    expect(mocks.keep).not.toHaveBeenCalled();
    for (let i = 0; i < 2; i++) await next();
    await act(() => button('Start tracking')!.props.onPress());
    expect(mocks.keep).toHaveBeenCalledWith('everyday', 'file:///tmp/new.jpg');
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ everyday: expect.objectContaining({ background: 'everyday-2.jpg' }) }));
    expect(mocks.drop).toHaveBeenCalledWith('everyday-1.jpg');
    expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(mocks.drop.mock.invocationCallOrder[0]);
    // Re-running setup is not a first finish, so the ledger does not replay its entrance.
    expect(takeReveal()).toBe(false);
  });
  it('holds on the finished card before closing, then opens Shortcut steps when auto-log was turned on', async () => {
    mocks.reduced = false;
    mocks.native = { requestNotifications: vi.fn().mockResolvedValue(true) };
    await open();
    for (let i = 0; i < 4; i++) await next();
    await act(() => tree.root.findByType(Toggle).props.onValueChange(true));
    await next();
    await act(() => button('Start tracking')!.props.onPress());
    expect(text()).toContain('Everyday is ready.');
    expect(press('Close setup').props.disabled).toBe(true);
    expect(card().props.built).toBe(6);
    expect(mocks.back).not.toHaveBeenCalled();
    await act(() => { vi.advanceTimersByTime(900); });
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith('AutoLog');
    expect(mocks.native.requestNotifications).toHaveBeenCalledOnce();
  });
  it('closes without saving, and stays closed without Everyday', async () => {
    await open();
    await act(() => press('Close setup').props.onPress());
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
    await act(() => tree.unmount());
    mocks.model.everyday = 'locked';
    await open();
    expect(text()).toContain('Everyday is part of Pro.');
    await act(() => button('Unlock Everyday')!.props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('Pro', { reason: 'everyday' });
  });
});

describe('Everyday card preview', () => {
  it('starts as a dashed outline and gains each piece as answers arrive', async () => {
    const props = { home: 'SGD' as const, cycle: 1, budget: '30000', look: 'scene:beach', autoLog: true, picked: ['Food' as const] };
    await act(() => { tree = create(<EverydayCard built={0} {...props} />); });
    expect(tree.root.findByType(Hero).props.tint).toBe('#2A2B33');
    expect(text()).not.toContain('SGD 0.00');
    expect(tree.root.findAllByType(Meter)).toHaveLength(0);
    await act(() => tree.update(<EverydayCard built={3} {...props} />));
    expect(text()).toContain('SGD 0.00');
    expect(text()).toContain('November 2026');
    expect(tree.root.findAllByType(Meter)).toHaveLength(1);
    expect(tree.root.findByType(Hero).props.art).toBeUndefined();
    await act(() => tree.update(<EverydayCard built={6} {...props} />));
    expect(tree.root.findByType(Hero).props.art).toBe('art');
    expect(text()).toContain('Auto-log');
  });
});
