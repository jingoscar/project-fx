import React from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { backgroundUri } from '../services/backgrounds';
import { Icon, Press, T, haptic, useSvgId, useTheme } from '../ui';

// Illustrated, offline backgrounds. Drawn at 400 x 260 and cropped to fill, so any card shape works.
type Scene = { id: string; name: string; tint: string; draw: (id: string) => React.ReactNode };
const sky = (id: string, top: string, bottom: string) => <>
  <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={top} /><Stop offset="1" stopColor={bottom} /></LinearGradient></Defs>
  <Rect width="400" height="260" fill={`url(#${id})`} />
</>;
// Deterministic lit windows for the skyline.
const windows: [number, number][] = [];
for (let i = 0, seed = 7; i < 90; i++) {
  seed = (seed * 9301 + 49297) % 233280;
  const x = 8 + (seed % 380), y = 120 + ((seed >> 3) % 120);
  windows.push([x - (x % 8), y - (y % 9)]);
}
const stars: [number, number, number][] = Array.from({ length: 46 }, (_, i) => [(i * 83) % 400, (i * 47) % 150, i % 5 === 0 ? 1.4 : 0.8]);
export const scenes: Scene[] = [
  { id: 'mountains', name: 'Mountains', tint: '#4B3F8F', draw: id => <>
    {sky(id, '#2B3A8C', '#F7A77B')}
    <Circle cx="292" cy="128" r="28" fill="#FFE2A8" opacity={0.9} />
    <Path d="M0 170 L70 92 L118 140 L176 70 L236 150 L300 96 L400 168 L400 260 L0 260 Z" fill="#6A57A6" opacity={0.85} />
    <Path d="M162 86 L176 70 L190 88 L182 84 L176 92 L169 84 Z M290 106 L300 96 L312 110 L304 106 L299 112 Z" fill="#fff" opacity={0.85} />
    <Path d="M0 200 L60 150 L120 196 L190 128 L260 192 L330 146 L400 196 L400 260 L0 260 Z" fill="#43357A" />
    <Path d="M0 236 L80 196 L150 232 L240 190 L320 230 L400 204 L400 260 L0 260 Z" fill="#221A49" />
  </> },
  { id: 'beach', name: 'Beach', tint: '#0E8DB8', draw: id => <>
    {sky(id, '#3EC3E8', '#C9F3FF')}
    <Circle cx="96" cy="72" r="24" fill="#FFF3B8" />
    <Rect y="150" width="400" height="56" fill="#0E8DB8" />
    <Path d="M0 162 Q50 156 100 162 T200 162 T300 162 T400 162 M0 182 Q50 176 100 182 T200 182 T300 182 T400 182" stroke="#fff" strokeOpacity={0.45} strokeWidth={2} fill="none" />
    <Path d="M0 206 Q120 186 230 200 T400 194 L400 260 L0 260 Z" fill="#F4D49B" />
    <Path d="M318 236 Q312 190 296 150" stroke="#3B2A1E" strokeWidth={6} fill="none" strokeLinecap="round" />
    <G fill="#1F6F4A">
      <Path d="M296 150 Q270 138 250 150 Q274 146 296 154 Z" /><Path d="M296 150 Q320 130 346 140 Q320 142 298 156 Z" />
      <Path d="M296 150 Q292 122 272 112 Q290 130 294 154 Z" /><Path d="M296 150 Q314 124 334 120 Q312 134 298 154 Z" />
    </G>
  </> },
  { id: 'city', name: 'City', tint: '#2A2466', draw: id => <>
    {sky(id, '#0B1026', '#3D2C72')}
    <Circle cx="320" cy="56" r="16" fill="#F3F0FF" opacity={0.9} />
    <Path d="M0 260 L0 150 L30 150 L30 120 L64 120 L64 160 L92 160 L92 96 L126 96 L126 140 L150 140 L150 110 L184 110 L184 70 L214 70 L214 132 L244 132 L244 104 L276 104 L276 150 L300 150 L300 88 L334 88 L334 136 L362 136 L362 116 L400 116 L400 260 Z" fill="#161A36" />
    <G fill="#FFD66B">{windows.map(([x, y], i) => <Rect key={i} x={x} y={y} width={3} height={4} opacity={i % 3 ? 0.85 : 0.4} />)}</G>
    <Rect y="236" width="400" height="24" fill="#0A0C1E" />
  </> },
  { id: 'forest', name: 'Forest', tint: '#2D6A4F', draw: id => <>
    {sky(id, '#9FD8C2', '#E6F4D8')}
    <Circle cx="300" cy="70" r="22" fill="#FFFBEA" opacity={0.9} />
    {[[150, '#5E9C7A', 26], [190, '#3E7A5B', 34], [228, '#24543D', 42]].map(([base, color, size], row) => <G key={row} fill={color as string}>
      {Array.from({ length: 12 }, (_, i) => {
        const x = i * 38 + (row % 2) * 19 - 10, h = (size as number) * (1 + ((i * 7 + row) % 3) * 0.25);
        return <Path key={i} d={`M${x} ${base} L${x + (size as number) / 2} ${(base as number) - h} L${x + (size as number)} ${base} Z`} />;
      })}
      <Rect y={base as number} width="400" height={260 - (base as number)} />
    </G>)}
  </> },
  { id: 'desert', name: 'Desert', tint: '#C2602E', draw: id => <>
    {sky(id, '#F9B233', '#F46B45')}
    <Circle cx="200" cy="120" r="46" fill="#FFE9A6" opacity={0.95} />
    <Path d="M0 170 Q100 140 190 166 T400 150 L400 260 L0 260 Z" fill="#E59A52" />
    <Path d="M0 206 Q140 168 260 200 T400 190 L400 260 L0 260 Z" fill="#C8723A" />
    <Path d="M0 240 Q160 214 300 236 T400 228 L400 260 L0 260 Z" fill="#9C5129" />
    <Path d="M70 208 L70 172 M70 186 Q58 186 58 174 M70 180 Q82 180 82 168" stroke="#4E3A1E" strokeWidth={5} strokeLinecap="round" fill="none" />
  </> },
  { id: 'aurora', name: 'Aurora', tint: '#0F3B4C', draw: id => <>
    {sky(id, '#040817', '#14304F')}
    <G fill="#fff">{stars.map(([x, y, r], i) => <Circle key={i} cx={x} cy={y} r={r} opacity={0.75} />)}</G>
    <Defs><LinearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#5CFFB3" stopOpacity={0} /><Stop offset="0.5" stopColor="#4DE8C2" stopOpacity={0.55} /><Stop offset="1" stopColor="#3B82F6" stopOpacity={0} /></LinearGradient></Defs>
    <Path d="M-20 120 Q80 30 180 100 T400 70 L400 150 Q300 120 200 150 T-20 170 Z" fill={`url(#${id}a)`} />
    <Path d="M0 214 Q90 182 180 206 T400 196 L400 260 L0 260 Z" fill="#081226" />
  </> },
];
// Plain colours share the scene id format, so they sync and validate exactly like scenes (no server change).
export const colors = [
  { id: 'ocean', name: 'Ocean', tint: '#0055E8' }, { id: 'violet', name: 'Violet', tint: '#6E4BD8' },
  { id: 'rose', name: 'Rose', tint: '#E8508B' }, { id: 'coral', name: 'Coral', tint: '#E8553A' },
  { id: 'amber', name: 'Amber', tint: '#D98A12' }, { id: 'mint', name: 'Mint', tint: '#1A9A74' },
  { id: 'teal', name: 'Teal', tint: '#0F8597' }, { id: 'graphite', name: 'Graphite', tint: '#3A3D45' },
];
export const sceneTint = (value: string | null | undefined) =>
  [...colors, ...scenes].find(entry => `scene:${entry.id}` === value)?.tint;

export function SceneArt({ id }: { id: string }) {
  const svg = useSvgId();
  const scene = scenes.find(s => s.id === id);
  if (!scene) return null;
  return <Svg width="100%" height="100%" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice">{scene.draw(svg)}</Svg>;
}
// What a Hero needs for a stored background: illustrated art, an on-device photo, or nothing (the tint shows).
export function backdrop(value: string | null | undefined, preview?: string | null) {
  if (preview) return { image: preview };
  if (!value) return {};
  if (value.startsWith('scene:')) return scenes.some(s => `scene:${s.id}` === value) ? { art: <SceneArt id={value.slice(6)} /> } : {};
  return { image: backgroundUri(value) };
}

// Colours and the photo button wrap in view; only scenes scroll sideways, so nothing hides off-screen.
export function BackgroundPicker({ value, preview, tint, onChange, onPhoto, picking = false }: {
  value: string | null; preview: string | null; tint: string; picking?: boolean;
  onChange: (value: string | null) => void; onPhoto: () => void;
}) {
  const { c, s } = useTheme();
  const photo = preview ?? (value && !value.startsWith('scene:') ? backgroundUri(value) : undefined);
  const chosen = (id: string) => !preview && value === `scene:${id}`;
  return <View style={{ gap: 14 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {[{ id: '', name: 'Default', tint }, ...colors].map(color => {
        const selected = color.id ? chosen(color.id) : !value && !preview;
        return <Press key={color.id || 'default'} scale={0.92} accessibilityRole="button" accessibilityLabel={`${color.name} colour`} accessibilityState={{ selected }}
          onPress={() => { haptic('select'); onChange(color.id ? `scene:${color.id}` : null); }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, padding: 3, borderWidth: 2, borderColor: selected ? c.accent : 'transparent' }}>
            <View style={{ flex: 1, borderRadius: 18, backgroundColor: color.tint, alignItems: 'center', justifyContent: 'center' }}>
              {selected && <Icon name="checkmark" size={14} color="#fff" />}
            </View>
          </View>
        </Press>;
      })}
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 2 }}>
      {scenes.map(scene => <Press key={scene.id} scale={0.95} accessibilityRole="button" accessibilityLabel={`${scene.name} scene`} accessibilityState={{ selected: chosen(scene.id) }}
        onPress={() => { haptic('select'); onChange(`scene:${scene.id}`); }}>
        <View style={{ gap: 6, alignItems: 'center' }}>
          <View style={{ width: 76, height: 52, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 2,
            borderColor: chosen(scene.id) ? c.accent : 'transparent' }}><SceneArt id={scene.id} /></View>
          <T style={[s.small, { fontWeight: chosen(scene.id) ? '600' : '400' }]}>{scene.name}</T>
        </View>
      </Press>)}
    </ScrollView>
    <Press scale={0.98} disabled={picking} accessibilityRole="button" accessibilityState={{ selected: !!photo, busy: picking }}
      accessibilityLabel={photo ? 'Choose a different photo' : 'Choose from Photos'} onPress={() => { haptic('select'); onPhoto(); }}>
      <View style={[s.row, { gap: 12, minHeight: 56, padding: 8, borderRadius: 16, borderCurve: 'continuous', backgroundColor: c.fill,
        borderWidth: 2, borderColor: photo ? c.accent : 'transparent' }]}>
        <View style={{ width: 56, height: 40, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.line }}>
          {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Icon name="photo.on.rectangle" size={18} color={c.ink} />}
        </View>
        <T style={{ flex: 1, fontWeight: '600' }}>{picking ? 'Opening Photos...' : photo ? 'Choose a different photo' : 'Choose from Photos'}</T>
        <Icon name="chevron.right" size={13} color={c.muted} fallback={'\u203a'} />
      </View>
    </Press>
  </View>;
}
