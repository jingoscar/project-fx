import React from 'react';
import { Image, View, useColorScheme } from 'react-native';
import type { SFSymbol } from 'expo-symbols';
import { Icon, T, useTheme } from '../ui';

// Each step shows a cropped Shortcuts screenshot: iOS 26 from the 26.5 simulator, iOS 27 from a device.
// An orange ring marks what to tap. Decorative: each step's text carries the same information, so screen readers skip them.
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
const TAP = '#FF9500';

// Targets are [x, y, width, height] fractions of the image, so the ring stays on target at any width.
type Box = [number, number, number, number];
function Shot({ src, aspect, tap }: { src: number; aspect: number; tap: Box[] }) {
  const edge = useColorScheme() === 'dark' ? '#2C2C2E' : '#D1D1D6';
  return <View {...hidden} style={{ aspectRatio: aspect, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: edge }}>
    <Image source={src} resizeMode="stretch" style={{ width: '100%', height: '100%' }} />
    {tap.map(([x, y, w, h]) => <View key={`${x}${y}`} pointerEvents="none" style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`,
      width: `${w * 100}%`, height: `${h * 100}%`, borderRadius: 999, borderWidth: 2.5, borderColor: TAP }} />)}
  </View>;
}

export const stepDiagrams = {
  ios26: [
    () => <Shot src={require('../../assets/autolog/ios26-1.png')} aspect={1206 / 440} tap={[[0.27, 0.54, 0.46, 0.4]]} />,
    () => <Shot src={require('../../assets/autolog/ios26-2.png')} aspect={1206 / 430} tap={[[0.04, 0.5, 0.92, 0.44]]} />,
    () => <Shot src={require('../../assets/autolog/ios26-3.png')} aspect={1206 / 870} tap={[[0.04, 0.61, 0.92, 0.2], [0.78, 0.055, 0.19, 0.165]]} />,
    () => <Shot src={require('../../assets/autolog/ios26-4.png')} aspect={1206 / 580} tap={[[0.04, 0.67, 0.92, 0.3]]} />,
    () => <Shot src={require('../../assets/autolog/ios26-5.png')} aspect={1206 / 540} tap={[[0.25, 0.49, 0.23, 0.2]]} />,
  ],
  ios27: [
    () => <Shot src={require('../../assets/autolog/ios27-1.png')} aspect={768 / 470} tap={[[0.414, 0.672, 0.172, 0.281]]} />,
    () => <Shot src={require('../../assets/autolog/ios27-2.png')} aspect={768 / 680} tap={[[0.8, 0.024, 0.161, 0.124]]} />,
    () => <Shot src={require('../../assets/autolog/ios27-3.png')} aspect={768 / 215} tap={[[0.052, 0.381, 0.896, 0.549]]} />,
    () => <Shot src={require('../../assets/autolog/ios27-4.png')} aspect={768 / 440} tap={[[0.479, 0.209, 0.23, 0.12], [0.763, 0.832, 0.161, 0.127]]} />,
    () => <Shot src={require('../../assets/autolog/ios27-5.png')} aspect={768 / 177} tap={[[0.271, 0.164, 0.221, 0.3], [0.081, 0.52, 0.258, 0.294]]} />,
  ],
};

const flow: { icon: SFSymbol; fallback: string; title: string; note: string }[] = [
  { icon: 'wave.3.right.circle.fill', fallback: '\u25CE', title: 'Tap to pay', note: 'Apple Pay' },
  { icon: 'bolt.fill', fallback: '\u26A1', title: 'Shortcuts runs', note: 'Sends amount and merchant' },
  { icon: 'bell.fill', fallback: '\u25CF', title: 'You get a ping', note: 'Logged in Pouchy' },
  { icon: 'tray.and.arrow.down.fill', fallback: '\u2193', title: 'Open Pouchy', note: 'It lands with an Auto tag' },
];

// How a purchase travels from the card to the ledger.
export function AutoLogFlow() {
  const { c, s } = useTheme();
  return <View accessible accessibilityLabel={flow.map((f, i) => `${i + 1}. ${f.title}: ${f.note}`).join('. ')} style={{ gap: 0 }}>
    {flow.map((f, i) => <View key={f.title}>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={f.icon} size={18} fallback={f.fallback} />
        </View>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>{f.title}</T>
          <T style={s.muted}>{f.note}</T>
        </View>
      </View>
      {i < flow.length - 1 && <View style={{ width: 2, height: 14, marginLeft: 17, backgroundColor: c.line }} />}
    </View>)}
  </View>;
}
