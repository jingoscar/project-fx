import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList, Modal, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashPathEffect, Group, Path } from '@shopify/react-native-skia';
import { tripSchema, type Trip } from '../src/domain';
import { fitMap, focusMap } from '../src/particles/mapGeometry';
import { focusGlobe } from '../src/particles/globeGeometry';
import type { PassportMapProps } from '../src/components/PassportMap';

const mocks = vi.hoisted(() => ({
  reduced: false, pro: true, globe: false, autoFinish: true, completions: [] as ((finished: boolean) => void)[],
  field: vi.fn((_pool: unknown, _count: number, _assemble: boolean, _paused: boolean, _size: number) => ({})),
  setError: vi.fn(),
  timing: vi.fn(), delay: vi.fn((_ms: number, animation: unknown) => animation), cancel: vi.fn(),
  pinch: {
    start: (_event: { focalX: number; focalY: number }) => {},
    update: (_event: { scale: number; focalX: number; focalY: number }) => {},
  },
}));
vi.mock('react-native', () => ({
  View: 'View', Modal: 'Modal', ScrollView: 'ScrollView', FlatList: 'FlatList',
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  Keyboard: { dismiss() {} },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 393, height: 852 }),
}));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34 }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('@shopify/react-native-skia', () => ({ Canvas: 'Canvas', Group: 'Group', Path: 'Path', DashPathEffect: 'DashPathEffect' }));
vi.mock('react-native-gesture-handler', () => {
  const gesture = (pinch = false) => {
    const chain = {
      enabled: () => chain, maxPointers: () => chain, minDistance: () => chain, maxDistance: () => chain,
      onBegin: () => chain, onChange: () => chain, onFinalize: () => chain, onEnd: () => chain,
      onStart: (run: typeof mocks.pinch.start) => { if (pinch) mocks.pinch.start = run; return chain; },
      onUpdate: (run: typeof mocks.pinch.update) => { if (pinch) mocks.pinch.update = run; return chain; },
    };
    return chain;
  };
  return { GestureHandlerRootView: 'GestureRoot', GestureDetector: 'GestureDetector',
    Gesture: { Pan: gesture, Pinch: () => gesture(true), Tap: gesture, Race: gesture, Simultaneous: gesture } };
});
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  return {
    default: { View: 'AnimatedView' }, Easing: { bezier() {}, linear: (t: number) => t }, ReduceMotion: { Never: 'never' },
    cancelAnimation: mocks.cancel, useReducedMotion: () => mocks.reduced, useAnimatedStyle: (read: () => object) => read(),
    useDerivedValue: (read: () => unknown) => ({ get: read }),
    useSharedValue<T,>(initial: T) {
      const current = useRef(initial);
      const shared = useRef({ get: () => current.current, set: (next: T) => { current.current = next; },
        modify: (update: (value: T) => T) => { current.current = update(current.current); } });
      return shared.current;
    },
    withSpring: (value: unknown) => value,
    withDelay: mocks.delay,
    withTiming: (value: unknown, config: unknown, done?: (finished: boolean) => void) => {
      mocks.timing(value, config);
      if (done) { mocks.completions.push(done); if (mocks.autoFinish) done(true); }
      return value;
    },
  };
});
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (run: () => void) => run() }));
vi.mock('../src/model', () => ({ useModelContext: () => ({ pro: mocks.pro, entitlementReady: true, setError: mocks.setError }) }));
vi.mock('../src/navigation', () => ({ navigation: { navigate() {} }, openNewTrip() {} }));
vi.mock('../src/particles/ParticleField', () => ({ ParticleField: 'ParticleField', useParticleField: mocks.field }));
vi.mock('../src/particles/world', () => ({
  MAP_PARTICLES: 6000, countryPath: (code: string) => `${code}-path`, worldPath: () => 'world-path',
  hitCountry: () => null, worldPool: () => ({ version: 1 }),
}));
vi.mock('../src/components/Flag', () => ({ Flag: 'Flag' }));
vi.mock('../src/components/GlobeCanvas', () => ({
  get globeAvailable() { return mocks.globe; },
  get GlobeCanvas() { return mocks.globe ? 'GlobeCanvas' : null; },
}));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Button: 'Button', DarkSurface: 'DarkSurface', Field: 'Field', Icon: 'Icon',
  PendingStatus: 'PendingStatus', Press: 'Press', T: 'Text', haptic() {},
  useTheme: () => ({ s: { heading: {}, row: {}, muted: {} } }),
}));
import { PassportMap } from '../src/components/PassportMap.ios';
import { GlobeCanvas } from '../src/components/GlobeCanvas';
import { ParticleField } from '../src/particles/ParticleField';
import { Button, Icon, Press } from '../src/ui';

let tree: ReactTestRenderer;
const viewport = { x: 16, y: 171, width: 361, height: 429 };
const source = { x: 38, y: 220, width: 317, height: 170 };
const trip = (start: string, countries: Trip['countries']): Trip => tripSchema.parse({
  id: '00000000-0000-4000-8000-000000000001', kind: 'trip', revision: 1, deleted: false,
  name: 'Trip', home: 'SGD', source: 'EUR', start, end: start, budget: null, completed: false, countries,
});
async function open(trips = [trip('2026-05-01', ['th']), trip('2026-07-01', ['au']), trip('2026-06-10', ['jp', 'kr'])],
  destinations: Pick<PassportMapProps, 'visited' | 'planned'> = { visited: [], planned: [] }) {
  await act(() => {
    tree = create(<PassportMap {...destinations} trips={trips} />, {
      createNodeMock: () => ({ measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) =>
        done(source.x, source.y, source.width, source.height) }),
    });
  });
  await act(() => tree.root.findByProps({ testID: 'passport-map-open' }).props.onPress());
}
function transform() { return tree.root.findAllByType(Group).find(node => node.props.transform?.get)!.props.transform.get(); }
function vectorLayer() { return tree.root.findByProps({ antiAlias: true }); }
function particleOpacity() { return tree.root.findAllByType(ParticleField).at(-1)!.parent!.props.opacity.get(); }
function expectedTransform(camera: ReturnType<typeof fitMap>) {
  return [{ translateX: camera.x }, { translateY: camera.y }, { scale: camera.scale }];
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 15, 12));
  mocks.reduced = false; mocks.pro = true; mocks.globe = false; mocks.autoFinish = true; mocks.completions = [];
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('Passport map opening and controls', () => {
  it('opens an edge-to-edge globe from the card, eases to the latest trip and returns on close', async () => {
    mocks.globe = true;
    await open();
    const globes = () => tree.root.findAllByType(GlobeCanvas!);
    const frame = () => globes()[1].parent!.props.style;
    expect(globes()).toHaveLength(2);
    expect(JSON.parse(globes()[0].props.focus)).toEqual(focusGlobe('jp'));
    // Starts exactly where the card's globe was, matching the particle hand-off.
    expect(JSON.parse(globes()[1].props.focus)).toEqual(focusGlobe('jp'));
    expect(frame()).toMatchObject({ left: source.x, top: source.y, width: source.width, height: source.height });
    expect(globes()[0].props.interactive).toBe(false);
    expect(globes()[1].props.interactive).toBe(false);
    await act(() => tree.root.findByType(Modal).props.onShow());
    // Full width and taller than the screen: no square crop around the sphere.
    const stage = frame();
    expect(stage.left).toBe(0);
    expect(stage.width).toBe(393);
    expect(stage.top).toBeLessThanOrEqual(0);
    expect(stage.top + stage.height).toBeGreaterThanOrEqual(852);
    expect(stage.top + stage.height / 2).toBeCloseTo(viewport.y + viewport.height / 2);
    expect(JSON.parse(globes()[1].props.focus)).toEqual(focusGlobe('jp', 1.4, 1));
    expect(globes()[1].props.interactive).toBe(true);
    expect(globes()[0].props.paused).toBe(true);
    await act(() => globes()[1].props.onCountry({ nativeEvent: { code: 'jp' } }));
    expect(JSON.parse(globes()[1].props.state).selected).toBe('jp');
    expect(JSON.stringify(tree.toJSON())).toContain('Japan');
    await act(() => globes()[1].props.onCountry({ nativeEvent: { code: 'not-a-country' } }));
    expect(JSON.parse(globes()[1].props.state).selected).toBe('jp');
    expect(mocks.setError).toHaveBeenCalledOnce();
    await act(() => tree.root.findAllByType(Button).find(node => node.props.title === 'Find a country')!.props.onPress());
    expect(globes()[1].props.interactive).toBe(false);
    const chooser = tree.root.findByType(FlatList);
    let row: ReactTestRenderer;
    await act(() => { row = create(chooser.props.renderItem({ item: 'sg' })); });
    await act(() => row!.root.findByType(Press).props.onPress());
    expect(JSON.parse(globes()[1].props.focus)).toEqual(focusGlobe('sg', 1.8, 2));
    expect(JSON.parse(globes()[1].props.state).selected).toBe('sg');
    await act(() => row!.unmount());
    await act(() => tree.root.findByProps({ testID: 'passport-map-close' }).props.onPress());
    expect(JSON.parse(globes()[1].props.focus)).toEqual(focusGlobe('jp', 1, 3));
    expect(frame()).toMatchObject({ left: source.x, top: source.y, width: source.width, height: source.height });
    expect(globes()[1].props.interactive).toBe(false);
    expect(globes()[1].props.paused).toBe(true);
  });
  it('opens on the whole globe without zooming when no trip has a destination', async () => {
    mocks.globe = true;
    await open([]);
    await act(() => tree.root.findByType(Modal).props.onShow());
    const globe = tree.root.findAllByType(GlobeCanvas!)[1];
    expect(JSON.parse(globe.props.focus)).toEqual(focusGlobe(null));
  });
  it('morphs from the card directly to the latest eligible first destination and reverses on close', async () => {
    await open();
    expect(transform()).toEqual(expectedTransform(fitMap(source)));
    expect(vectorLayer().props.opacity.get()).toBe(0);
    expect(particleOpacity()).toBe(1);
    expect(mocks.field.mock.lastCall![3]).toBe(false);
    await act(() => tree.root.findByType(Modal).props.onShow());
    expect(vectorLayer().props.opacity.get()).toBe(1);
    expect(particleOpacity()).toBe(0);
    expect(mocks.field.mock.lastCall![3]).toBe(true);
    expect(mocks.delay).toHaveBeenCalledWith(160, 1);
    expect(mocks.timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 280 }));
    expect(mocks.timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 120 }));
    const [x, y, scale] = transform();
    const focus = focusMap('jp', viewport);
    expect(x.translateX).toBeCloseTo(focus.x);
    expect(y.translateY).toBeCloseTo(focus.y);
    expect(scale.scale).toBeCloseTo(focus.scale);
    await act(() => tree.root.findByProps({ testID: 'passport-map-close' }).props.onPress());
    expect(vectorLayer().props.opacity.get()).toBe(0);
    expect(particleOpacity()).toBe(1);
    expect(mocks.field.mock.lastCall![3]).toBe(false);
    expect(mocks.timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: 120 }));
    expect(mocks.timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: 240 }));
    expect(transform()).toEqual(expectedTransform(fitMap(source)));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
    await act(() => tree.root.findByType(Modal).props.onDismiss());
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  });
  it('uses the same destination without camera movement under Reduce Motion', async () => {
    mocks.reduced = true;
    await open();
    const focused = expectedTransform(focusMap('jp', viewport));
    expect(transform()).toEqual(focused);
    expect(vectorLayer().props.opacity.get()).toBe(1);
    expect(particleOpacity()).toBe(0);
    await act(() => tree.root.findByType(Modal).props.onShow());
    expect(transform()).toEqual(focused);
    expect(mocks.delay).not.toHaveBeenCalled();
    expect(mocks.timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 180 }));
    await act(() => tree.root.findByProps({ testID: 'passport-map-close' }).props.onPress());
    expect(transform()).toEqual(focused);
    expect(mocks.timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: 150 }));
    expect(particleOpacity()).toBe(0);
  });
  it('keeps the whole world when there are only future trips', async () => {
    mocks.reduced = true;
    await open([trip('2026-07-01', ['au'])]);
    expect(transform()).toEqual(expectedTransform(fitMap(viewport)));
  });
  it('centers both close icons inside the animated content with 44-point targets', async () => {
    await open();
    await act(() => tree.root.findByType(Modal).props.onShow());
    await act(() => tree.root.findByType(Button).props.onPress());
    await act(() => tree.root.findByType(FlatList).props.renderItem({ item: 'jp' }).props.onPress());
    for (const label of ['Close map', 'Clear selected country']) {
      const button = tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === label)!;
      const content = button.findByType(View);
      expect(content.props.style).toMatchObject({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' });
      expect(content.findByType(Icon).props.name).toBe('xmark');
    }
    await act(() => tree.root.findByProps({ accessibilityLabel: 'Clear selected country' }).props.onPress());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Clear selected country' })).toHaveLength(0);
    expect(tree.root.findByType(Modal).props.visible).toBe(true);
  });
  it('preserves the Pro gate', async () => {
    mocks.pro = false;
    await open();
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  });
  it('keeps visited fills and planned dashes in the same vector camera with constant screen widths at maximum zoom', async () => {
    await open(undefined, { visited: [['jp', '#4E80FF']], planned: ['jp', 'au', 'sg'] });
    await act(() => tree.root.findByType(Modal).props.onShow());
    const vector = vectorLayer();
    const paths = vector.findAllByType(Path);
    expect(paths.find(node => node.props.path === 'jp-path')!.props.color).toBe('#4E80FF');
    expect(paths.filter(node => node.props.path === 'jp-path')).toHaveLength(1);
    const border = paths.find(node => node.props.path === 'world-path' && node.props.style === 'stroke')!;
    const planned = paths.find(node => node.props.path === 'au-path')!;
    const tiny = paths.find(node => node.props.path === 'sg-path')!;
    const assertWidths = () => {
      const scale = transform()[2].scale;
      expect(border.props.strokeWidth.get() * scale).toBeCloseTo(0.6);
      expect(planned.props.strokeWidth.get() * scale).toBeCloseTo(1.5);
      expect(tiny.props.strokeWidth.get() * scale).toBeCloseTo(1.5);
      const [dash, gap] = planned.findByType(DashPathEffect).props.intervals.get();
      expect(dash * scale).toBeCloseTo(4);
      expect(gap * scale).toBeCloseTo(3);
    };
    assertWidths();
    await act(() => {
      mocks.pinch.start({ focalX: 180, focalY: 350 });
      mocks.pinch.update({ scale: 10, focalX: 180, focalY: 350 });
    });
    expect(transform()[2].scale).toBe(fitMap(viewport).scale * 8);
    assertWidths();
    expect(vector.props.opacity.get()).toBe(1);
    expect(particleOpacity()).toBe(0);
  });
  it('does not pause the returning particles if an opening completion arrives after close', async () => {
    mocks.autoFinish = false;
    await open();
    await act(() => tree.root.findByType(Modal).props.onShow());
    const finishOpening = mocks.completions[0];
    expect(mocks.field.mock.lastCall![3]).toBe(false);
    await act(() => tree.root.findByProps({ testID: 'passport-map-close' }).props.onPress());
    await act(() => finishOpening(true));
    expect(mocks.field.mock.lastCall![3]).toBe(false);
    expect(vectorLayer().props.opacity.get()).toBe(0);
    expect(mocks.cancel).toHaveBeenCalledWith(vectorLayer().props.opacity);
  });
});
