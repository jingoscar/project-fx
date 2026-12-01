import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Pressable } from 'react-native';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { expenseSchema, tripSchema, type RecordData } from '../src/domain';
import type { StoryScene } from '../src/story';

const mocks = vi.hoisted(() => ({
  model: { pro: true, entitlementReady: true, entitlementError: null, namespace: 'alice', records: [] as RecordData[], setError: vi.fn() },
  reduced: false, reader: false, available: true, back: vi.fn(), share: vi.fn(), cancel: vi.fn(),
  appState: (_state: string) => {},
  pan: { start: () => {}, end: (_event: { translationY: number; velocityY: number }) => {} },
}));
const ui = vi.hoisted(() => {
  let running = false;
  return {
    run(work: () => void) {
      if (running) { work(); return; }
      // Shared-value writes from JS are queued, while reads see the current UI value.
      queueMicrotask(() => {
        running = true;
        try { work(); } finally { running = false; }
      });
    },
  };
});
vi.mock('../src/model', () => ({ useModelContext: () => mocks.model }));
vi.mock('../src/screens/Premium', () => ({ StoryScreen: 'LegacyStory' }));
vi.mock('../src/components/StoryCanvas', () => ({ get storyAvailable() { return mocks.available; }, AnimatedStoryCanvas: 'StoryCanvas' }));
vi.mock('../src/services/storyExport', () => ({ shareStory: mocks.share }));
vi.mock('../modules/travel-native', () => ({ travelNative: { cancelStoryExport: mocks.cancel } }));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34 }) }));
vi.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 393, height: 852 }),
  AppState: { currentState: 'active', addEventListener: (_name: string, callback: typeof mocks.appState) => {
    mocks.appState = callback; return { remove() {} };
  } },
  AccessibilityInfo: { isScreenReaderEnabled: async () => mocks.reader, addEventListener: () => ({ remove() {} }) },
}));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  type Timing = { animation: true; to: unknown; duration: number; done?: (finished: boolean) => void };
  const isTiming = (value: unknown): value is Timing => typeof value === 'object' && value !== null && 'animation' in value;
  return {
    default: { View: 'AnimatedView' }, Easing: { bezier() {}, linear: (t: number) => t }, ReduceMotion: { Never: 'never' },
    useReducedMotion: () => mocks.reduced, useAnimatedStyle: (read: () => object) => read(),
    useSharedValue(initial: unknown) {
      const state = useRef({ value: initial, timing: null as Timing | null, start: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
      const shared = useRef({
        get: () => {
          const current = state.current;
          if (current.timing && typeof current.value === 'number' && typeof current.timing.to === 'number') {
            const progress = Math.min(1, (Date.now() - current.start) / Math.max(1, current.timing.duration));
            return current.value + (current.timing.to - current.value) * progress;
          }
          return current.value;
        },
        cancel: () => ui.run(() => {
          const current = state.current, timing = current.timing;
          current.value = shared.current.get();
          clearTimeout(current.timer); current.timing = null; timing?.done?.(false);
        }),
        set: (next: unknown) => ui.run(() => {
          shared.current.cancel();
          const current = state.current;
          if (!isTiming(next)) { current.value = next; return; }
          current.start = Date.now(); current.timing = next;
          if (typeof next.to !== 'number') current.value = next.to;
          current.timer = setTimeout(() => { current.value = next.to; current.timing = null; next.done?.(true); }, next.duration);
        }),
      });
      return shared.current;
    },
    cancelAnimation: (value: { cancel: () => void }) => value.cancel(),
    withSpring: (value: unknown) => value,
    withTiming: (to: unknown, config: { duration: number }, done?: (finished: boolean) => void): Timing =>
      ({ animation: true, to, duration: config.duration, done }),
  };
});
vi.mock('react-native-worklets', () => ({
  scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args),
  scheduleOnUI: (run: (...args: unknown[]) => void, ...args: unknown[]) => ui.run(() => run(...args)),
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'GestureDetector',
  Gesture: { Pan: () => {
    const chain = { enabled: () => chain, maxPointers: () => chain, activeOffsetY: () => chain, failOffsetX: () => chain,
      onStart: (callback: () => void) => { mocks.pan.start = callback; return chain; }, onUpdate: () => chain,
      onEnd: (callback: typeof mocks.pan.end) => { mocks.pan.end = callback; return chain; }, onFinalize: () => chain };
    return chain;
  } },
}));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Button: 'Button', DarkSurface: 'DarkSurface', Icon: 'Icon', Page: 'Page',
  PendingStatus: 'PendingStatus', Press: 'Press', T: 'Text', Toggle: 'Toggle', haptic() {},
  useTheme: () => ({ s: { small: {} } }),
}));
import { StoryScreen } from '../src/screens/Story';
import { AnimatedStoryCanvas } from '../src/components/StoryCanvas';
import { Button, Press, Toggle } from '../src/ui';

let tree: ReactTestRenderer;
const trip = tripSchema.parse({ kind: 'trip', id: '00000000-0000-4000-8000-000000000001', revision: 1, deleted: false,
  name: 'Tokyo after dark', home: 'SGD', source: 'JPY', start: '2026-11-01', end: '2026-11-04', budget: '20000', completed: true, countries: ['jp'] });
const entries = [
  { homeAmount: '3000', date: '2026-11-01', category: 'Food' },
  { homeAmount: '6000', date: '2026-11-02', category: 'Stay' },
  { homeAmount: '2000', date: '2026-11-02', category: 'Stay' },
  { homeAmount: '1000', date: '2026-11-02', category: 'Food' },
  { homeAmount: '1000', date: '2026-11-03', category: 'Transport' },
  { homeAmount: '1000', date: '2026-11-04', category: 'Experiences' },
].map((fields, index) => expenseSchema.parse({
  kind: 'expense', id: `00000000-0000-4000-8000-${String(index + 10).padStart(12, '0')}`,
  revision: 1, deleted: false, tripId: trip.id, amount: fields.homeAmount, currency: 'SGD',
  rate: null, fee: '0', actual: true, name: '', note: '', occurredAt: '2026-11-02T10:00:00Z', timezone: 'Asia/Singapore', ...fields,
}));
const durations = [6000, 7000, 7000, 8000, 8000, 6000];
const canvas = () => tree.root.findByType(AnimatedStoryCanvas!);
const scene = (): StoryScene => JSON.parse(canvas().props.scene);
const tick = async (ms: number) => { await act(() => { vi.advanceTimersByTime(ms); }); };
async function open(share = false) {
  type Navigation = React.ComponentProps<typeof StoryScreen>['navigation'];
  const navigation: Pick<Navigation, 'goBack'> = { goBack: mocks.back };
  await act(() => { tree = create(<StoryScreen navigation={navigation as Navigation}
    route={{ key: 'story', name: 'Story', params: { tripId: trip.id, share, origin: { x: 250, y: 400, width: 108, height: 192 } } }} />); });
  await tick(mocks.reduced ? 180 : 260);
}
async function button(title: string) {
  await act(() => tree.root.findAllByType(Button).find(node => node.props.title === title)!.props.onPress());
}
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-10T00:00:00Z'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.model.records = [trip, ...entries]; mocks.model.pro = true; mocks.model.entitlementReady = true;
  mocks.reduced = false; mocks.reader = false; mocks.available = true;
  mocks.share.mockResolvedValue(undefined); mocks.cancel.mockResolvedValue(undefined);
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('full-screen story playback', () => {
  it('plays each authored duration, advances once and stops on the last chapter', async () => {
    await open();
    for (let i = 0; i < durations.length; i++) {
      expect(scene().index).toBe(i);
      expect(scene().durationMs).toBe(durations[i]);
      await tick(durations[i] - 1); expect(scene().index).toBe(i);
      await tick(1); expect(scene().index).toBe(Math.min(5, i + 1));
    }
    await tick(15000); expect(scene().index).toBe(5);
  });
  it('plays the previous chapter for its full duration after the last chapter finishes', async () => {
    await open();
    for (const duration of durations) await tick(duration);
    expect(scene().index).toBe(5);
    await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Previous story')!.props.onPress());
    expect(scene().index).toBe(4);
    await tick(7999); expect(scene().index).toBe(4);
    await tick(1); expect(scene().index).toBe(5);
  });
  it('replays from the first chapter with fresh six- then seven-second timers', async () => {
    await open();
    for (const duration of durations) await tick(duration);
    expect(scene().index).toBe(5);
    await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Replay stories')!.props.onPress());
    expect(scene().index).toBe(0);
    await tick(5999); expect(scene().index).toBe(0);
    await tick(1); expect(scene().index).toBe(1);
    await tick(6999); expect(scene().index).toBe(1);
    await tick(1); expect(scene().index).toBe(2);
  });
  it('pauses while held and resumes the remaining time rather than restarting', async () => {
    await open(); await tick(2000);
    await act(() => tree.root.findByType(Pressable).props.onPressIn());
    expect(canvas().props.playing).toBe(false);
    await tick(9000); expect(scene().index).toBe(0);
    await act(() => tree.root.findByType(Pressable).props.onPressOut());
    await tick(3999); expect(scene().index).toBe(0);
    await tick(1); expect(scene().index).toBe(1);
  });
  it('supports tap navigation and resets the chapter timer', async () => {
    await open(); await tick(3000);
    await act(() => tree.root.findByType(Pressable).props.onPress({ nativeEvent: { locationX: 300 } }));
    expect(scene().index).toBe(1);
    await tick(6999); expect(scene().index).toBe(1);
    await act(() => tree.root.findByType(Pressable).props.onPress({ nativeEvent: { locationX: 20 } }));
    expect(scene().index).toBe(0);
  });
  it('pauses in the background and disables autoplay for VoiceOver', async () => {
    await open();
    await act(() => mocks.appState('background'));
    await tick(12000); expect(scene().index).toBe(0); expect(canvas().props.playing).toBe(false);
    await act(() => mocks.appState('active'));
    await tick(6000); expect(scene().index).toBe(1);
    await act(() => tree.unmount());
    mocks.reader = true;
    await open(); await tick(12000);
    expect(scene().index).toBe(0);
    expect(canvas().props.poster).toBe(true);
  });
  it('returns to the original card on close or a fast downward flick', async () => {
    await open();
    await act(() => { mocks.pan.start(); mocks.pan.end({ translationY: 28, velocityY: 800 }); });
    expect(mocks.back).not.toHaveBeenCalled();
    await tick(220); expect(mocks.back).toHaveBeenCalledOnce();
    await act(() => tree.unmount());
    mocks.back.mockClear(); await open();
    await act(() => tree.root.findByProps({ testID: 'story-close' }).props.onPress());
    await tick(220); expect(mocks.back).toHaveBeenCalledOnce();
  });
  it('requires a preview, includes amounts by default and shares only the selected chapter', async () => {
    await open(true);
    expect(canvas().props.poster).toBe(true);
    expect(tree.root.findByType(Toggle).props.value).toBe(true);
    await tick(20000); expect(scene().index).toBe(0);
    await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Next story')!.props.onPress());
    await button('Share clip');
    expect(mocks.share).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }), 'mp4', false, expect.any(Function));
    await act(() => tree.root.findByType(Toggle).props.onValueChange(false));
    expect(tree.root.findByType(Toggle).props.value).toBe(false);
    await button('Share image');
    expect(mocks.share).toHaveBeenLastCalledWith(expect.objectContaining({ index: 1 }), 'png', false, expect.any(Function));
  });
  it('uses the adaptive count for sparse trips, including replay from the final film', async () => {
    mocks.model.records = [trip];
    await open();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Chapter 1 of 2' })).toHaveLength(1);
    await tick(6000); expect(scene().kind).toBe('verdict');
    await tick(12000); expect(scene().index).toBe(1);
    await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Replay stories')!.props.onPress());
    await tick(5999); expect(scene().kind).toBe('intro');
  });
  it('keeps the selected film and duration when toggling privacy in the share preview', async () => {
    await open(true);
    for (let i = 0; i < 4; i++)
      await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Next story')!.props.onPress());
    expect(scene().kind).toBe('budget');
    await act(() => tree.root.findByType(Toggle).props.onValueChange(false));
    expect(scene().kind).toBe('budget');
    expect(scene().durationMs).toBe(8000);
    expect(canvas().props.scene).not.toContain('SGD');
    await button('Back to replay');
    await tick(7999); expect(scene().kind).toBe('budget');
    await tick(1); expect(scene().kind).toBe('verdict');
  });
  it('uses the legacy replay when the installed renderer is incompatible', async () => {
    mocks.available = false;
    await open();
    expect(tree.root.findAllByType(AnimatedStoryCanvas!)).toHaveLength(0);
    expect(mocks.share).not.toHaveBeenCalled();
  });
  it('uses reduced-motion playback and passes that preference to exports', async () => {
    mocks.reduced = true;
    await open(true);
    expect(canvas().props.reducedMotion).toBe(true);
    await button('Share clip');
    expect(mocks.share).toHaveBeenCalledWith(expect.anything(), 'mp4', true, expect.any(Function));
  });
  it('opens a preview without sharing and cancels pending exports before leaving', async () => {
    let finish!: () => void;
    mocks.share.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    await open();
    await button('Share this chapter');
    expect(canvas().props.poster).toBe(true);
    expect(mocks.share).not.toHaveBeenCalled();
    await act(() => { void tree.root.findAllByType(Button).find(node => node.props.title === 'Share clip')!.props.onPress(); });
    const current = mocks.share.mock.lastCall![3];
    expect(current()).toBe(true);
    expect(tree.root.findByProps({ testID: 'story-close' }).props.disabled).toBe(true);
    await button('Cancel export');
    expect(mocks.cancel).toHaveBeenCalledOnce();
    expect(current()).toBe(false);
    await act(() => finish());
  });
  it('does not render financial stories without a ready Pro entitlement', async () => {
    mocks.model.pro = false;
    await open();
    expect(tree.root.findAllByType(AnimatedStoryCanvas!)).toHaveLength(0);
    expect(mocks.share).not.toHaveBeenCalled();
  });
});
