import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { piggySchema, prefsSchema } from '../src/domain';

vi.mock('react-native', () => ({ View: 'View', Image: 'Image', ScrollView: 'ScrollView', StyleSheet: { absoluteFill: {} } }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Defs: 'Defs', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop' }));
vi.mock('../src/services/backgrounds', () => ({ backgroundUri: (name: string) => `file:///docs/backgrounds/${name}` }));
vi.mock('../src/ui', () => ({
  Icon: 'Icon', Press: 'Press', T: 'Text', haptic() {}, useSvgId: () => 'svg',
  useTheme: () => ({ c: { accent: 'blue', fill: 'grey', line: 'grey', ink: 'black', muted: 'grey' }, s: new Proxy({}, { get: () => ({}) }) }),
}));
import { BackgroundPicker, backdrop, colors, sceneTint } from '../src/components/Scenes';
import { Press } from '../src/ui';

let tree: ReactTestRenderer;
const props = { value: null as string | null, preview: null as string | null, tint: '#0055E8', onChange: vi.fn(), onPhoto: vi.fn() };
const press = (label: string) => tree.root.findAll(node => node.type === Press && node.props.accessibilityLabel === label)[0];
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.unstubAllGlobals(); });

describe('backgrounds', () => {
  it('stores colours like scenes so they validate and sync without a server change', () => {
    for (const color of colors) {
      expect(piggySchema.shape.background.parse(`scene:${color.id}`)).toBe(`scene:${color.id}`);
      expect(prefsSchema.parse({ everyday: { background: `scene:${color.id}` } }).everyday.background).toBe(`scene:${color.id}`);
    }
    expect(sceneTint('scene:rose')).toBe('#E8508B');
    expect(backdrop('scene:rose')).toEqual({});
    expect(backdrop('scene:beach').art).toBeTruthy();
    expect(backdrop('everyday-1.jpg')).toEqual({ image: 'file:///docs/backgrounds/everyday-1.jpg' });
    expect(backdrop('scene:beach', 'file:///tmp/new.jpg')).toEqual({ image: 'file:///tmp/new.jpg' });
    expect(backdrop('scene:unknown')).toEqual({});
  });
  it('offers the default, eight colours, six scenes and a photo button without hiding anything off-screen', async () => {
    await act(() => { tree = create(<BackgroundPicker {...props} />); });
    expect(press('Default colour').props.accessibilityState.selected).toBe(true);
    await act(() => press('Rose colour').props.onPress());
    expect(props.onChange).toHaveBeenLastCalledWith('scene:rose');
    await act(() => press('Beach scene').props.onPress());
    expect(props.onChange).toHaveBeenLastCalledWith('scene:beach');
    await act(() => press('Default colour').props.onPress());
    expect(props.onChange).toHaveBeenLastCalledWith(null);
    await act(() => press('Choose from Photos').props.onPress());
    expect(props.onPhoto).toHaveBeenCalledOnce();
    expect(tree.root.findAll(node => node.type === Press)).toHaveLength(1 + 8 + 6 + 1);
  });
  it('marks the chosen colour or photo and disables the photo button while Photos opens', async () => {
    await act(() => { tree = create(<BackgroundPicker {...props} value="scene:mint" />); });
    expect(press('Mint colour').props.accessibilityState.selected).toBe(true);
    expect(press('Default colour').props.accessibilityState.selected).toBe(false);
    await act(() => tree.update(<BackgroundPicker {...props} value="piggy-1.jpg" picking />));
    expect(press('Choose a different photo').props.disabled).toBe(true);
    expect(press('Choose a different photo').props.accessibilityState.selected).toBe(true);
  });
});
