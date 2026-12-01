import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ reduced: false, rows: [] as { key: string; value: string | null }[], writes: vi.fn() }));
vi.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', StyleSheet: { absoluteFill: { position: 'absolute' } },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
}));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Defs: 'Defs', LinearGradient: 'LinearGradient', Path: 'Path', Stop: 'Stop' }));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  const chain: Record<string, unknown> = {};
  for (const key of ['duration', 'easing']) chain[key] = () => chain;
  return {
    default: { View: 'AnimatedView', Text: 'AnimatedText' }, Easing: { bezier: () => (t: number) => t }, ReduceMotion: { Never: 'never' },
    FadeInUp: chain, useReducedMotion: () => mocks.reduced, useAnimatedStyle: (read: () => object) => read(),
    useSharedValue<T,>(initial: T) {
      const value = useRef(initial);
      return useRef({ get: () => value.current, set: (next: T) => { value.current = next; } }).current;
    },
    withTiming: (to: unknown) => to, withSpring: (to: unknown) => to, withDelay: (_ms: number, animation: unknown) => animation,
  };
});
vi.mock('../src/ui', () => ({ fonts: { semibold: 'Poppins-SemiBold' }, useSvgId: () => 'tag' }));
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => mocks.rows.filter(row => row.key.startsWith(prefix)),
  writeAtomic: mocks.writes,
}));

let tree: ReactTestRenderer;
type Splash = typeof import('../src/components/LaunchSplash');
type Launch = typeof import('../src/launch');
let splash: Splash, launch: Launch;
const flat = (node: ReactTestInstance) => Object.assign({}, ...[node.props.style].flat(3).filter(Boolean)) as Record<string, any>;
const views = () => tree.root.findAll(node => (node.type as unknown) === 'AnimatedView');
const stage = () => flat(views()[0]);
// String length is max(80, 800 * 0.44 - 168 / 2) = 268, so the tag rests at y 268 with its centre at 352.
const flight = () => flat(views().find(node => flat(node).top === 268)!);
const label = () => tree.root.findAll(node => (node.type as unknown) === 'AnimatedText')[0]?.props.children;
const tick = async (ms: number) => { await act(() => { vi.advanceTimersByTime(ms); }); if (tree.toJSON()) await refresh(); };
let last: [('play' | 'skip' | null), boolean] = [null, false];
async function render(decision: 'play' | 'skip' | null, ready: boolean) {
  last = [decision, ready];
  await act(() => { tree = create(<splash.LaunchSplash decision={decision} ready={ready} home="SGD" />,
    { createNodeMock: () => ({ measureInWindow: (done: (x: number, y: number) => void) => done(0, 0) }) }); });
}
const rerender = (decision: 'play' | 'skip' | null, ready: boolean) => {
  last = [decision, ready];
  return act(() => tree.update(<splash.LaunchSplash decision={decision} ready={ready} home="SGD" />));
};
// Shared values animate off the React tree; re-render to read their latest targets.
const refresh = () => rerender(...last);
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.reduced = false; mocks.rows = [];
  splash = await import('../src/components/LaunchSplash');
  launch = await import('../src/launch');
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('launch splash', () => {
  it('holds black while deciding, rolls foreign currencies to home, waits for records, then lands the tag on Convert', async () => {
    launch.setLaunchTarget({ x: 20, y: 500, width: 300, height: 46 });
    await render(null, false);
    expect(stage().opacity).toBe(1);
    expect(label()).toBe('Pouchy');
    await tick(1000);
    expect(tree.toJSON()).not.toBeNull();
    await rerender('play', false);
    expect(label()).toBe('\u00a5');
    await tick(110); expect(label()).toBe('\u20ac');
    await tick(110); expect(label()).toBe('\u00a3');
    await tick(110); expect(label()).toBe('\u0e3f');
    await tick(110); expect(label()).toBe('SGD');
    await tick(1000);
    expect(stage().opacity).toBe(1);
    await rerender('play', true);
    await refresh();
    expect(stage().opacity).toBe(0);
    // Tag centre (200, 352) flies to the right-aligned number centre (20 + 300 - 70, 500 + 46 / 2).
    expect(flight().transform).toEqual([{ translateX: 50 }, { translateY: 171 }, { scale: expect.closeTo(46 / 168 * 0.9, 5) }]);
    expect(flight().opacity).toBe(0);
    await tick(299);
    expect(tree.toJSON()).not.toBeNull();
    await tick(1);
    expect(tree.toJSON()).toBeNull();
  });
  it('plays its full short beat even when records are ready at once, and stops at the cap when they never are', async () => {
    await render('play', true);
    await tick(619);
    expect(stage().opacity).toBe(1);
    await tick(1);
    expect(stage().opacity).toBe(0);
    await act(() => tree.unmount());
    vi.resetModules();
    splash = await import('../src/components/LaunchSplash');
    await render('play', false);
    await tick(2499);
    expect(stage().opacity).toBe(1);
    await tick(1);
    expect(stage().opacity).toBe(0);
  });
  it('fades straight out for link launches and first runs, and a tap skips the animation', async () => {
    await render('skip', false);
    await refresh();
    expect(label()).toBe('Pouchy');
    expect(stage().opacity).toBe(0);
    await tick(220);
    expect(tree.toJSON()).toBeNull();
    await act(() => tree.unmount());
    vi.resetModules();
    splash = await import('../src/components/LaunchSplash');
    await render('play', false);
    await act(() => tree.root.find(node => (node.type as unknown) === 'Pressable').props.onPress());
    await refresh();
    expect(stage().opacity).toBe(0);
    expect(flight().transform).toEqual([{ translateX: 0 }, { translateY: 0 }, { scale: 1 }]);
    await tick(220);
    expect(tree.toJSON()).toBeNull();
  });
  it('fades without travel when Convert has not reported a landing spot', async () => {
    launch.setLaunchTarget(null);
    await render('play', true);
    await tick(620);
    expect(flight().transform).toEqual([{ translateX: 0 }, { translateY: 0 }, { scale: 1 }]);
    expect(stage().opacity).toBe(0);
  });
  it('shows the home currency at once with Reduce Motion, and fades after a shorter hold', async () => {
    mocks.reduced = true;
    await render('play', true);
    expect(label()).toBe('SGD');
    await tick(110);
    expect(label()).toBe('SGD');
    await tick(199);
    expect(stage().opacity).toBe(1);
    await tick(1);
    expect(stage().opacity).toBe(0);
  });
  it('plays once per app process', async () => {
    await render('play', true);
    await tick(1000);
    await act(() => tree.unmount());
    await render('play', true);
    expect(tree.toJSON()).toBeNull();
  });
});

describe('launch decision', () => {
  it('plays only after this device has finished the Intro, and remembers it outside account data', async () => {
    expect(await launch.splashAllowed()).toBe(false);
    mocks.rows = [{ key: 'launch-splash', value: 'on' }];
    expect(await launch.splashAllowed()).toBe(true);
    await launch.rememberOnboarded(true);
    expect(mocks.writes).toHaveBeenLastCalledWith([{ key: 'launch-splash', value: 'on' }]);
    await launch.rememberOnboarded(false);
    expect(mocks.writes).toHaveBeenLastCalledWith([{ key: 'launch-splash', value: null }]);
  });
  it('treats only Pouchy links as link launches', () => {
    expect(launch.isLaunchLink('pouchy://everyday')).toBe(true);
    expect(launch.isLaunchLink('pouchy://convert?source=USD&home=SGD')).toBe(true);
    expect(launch.isLaunchLink('https://example.com')).toBe(false);
    expect(launch.isLaunchLink(null)).toBe(false);
  });
});
