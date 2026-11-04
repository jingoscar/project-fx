import { Platform } from 'react-native';
import type { Palette } from './ui';

// iOS 26 draws Liquid Glass bars with a system scroll-edge effect; adding our own blur on top would double it.
export const liquidGlassBars = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

// Global translucent header with a small centered title: content scrolls underneath a frosted bar
// (iOS 17-25) or the soft Liquid Glass scroll edge (iOS 26+).
export function translucentHeader(c: Palette) {
  if (Platform.OS !== 'ios') return { headerShadowVisible: false, headerTintColor: c.ink, headerTitleStyle: { color: c.ink } };
  return {
    headerShown: true,
    headerTransparent: true,
    headerBlurEffect: liquidGlassBars ? undefined : 'systemChromeMaterial',
    headerShadowVisible: false,
    // iOS 27 resolves 'automatic' to a hard cut under the bar; ask for the soft fade explicitly.
    scrollEdgeEffects: { top: 'soft' },
    headerLargeTitleEnabled: false,
    headerTitleAlign: 'center',
    headerTintColor: c.ink,
    // The face carries the weight; adding fontWeight to a single-face family can make iOS fall back to the system font.
    headerTitleStyle: { color: c.ink, fontFamily: 'Poppins-SemiBold' },
  } as const;
}
