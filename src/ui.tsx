import React, { useId } from 'react';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useColorScheme,
  type ColorValue, type SwitchProps, type TextProps, type TextInputProps, type ViewProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import type { Expense } from './domain';

// Monochrome system: frosted grey canvas, ink and white type, one electric blue taken from the app icon's dot.
// Colour lives only on cards and buttons (tones); the page itself never carries hue.
const lightPalette = {
  bg: '#ECECEF', backdrop: ['#F7F7F9', '#E9E9EC', '#DEDEE2'], surface: 'rgba(255,255,255,0.66)', solid: '#FFFFFF', fill: 'rgba(10,10,12,0.06)',
  ink: '#0A0A0C', inverse: '#FFFFFF', muted: 'rgba(10,10,12,0.52)', line: 'rgba(10,10,12,0.10)', accent: '#0055E8',
  danger: '#FF3B30', success: '#34C759', heroInk: '#0A0A0C', heroEdge: 'rgba(255,255,255,0)',
};
const darkPalette: Palette = {
  bg: '#000000', backdrop: ['#1A1A1C', '#0B0B0C', '#000000'], surface: 'rgba(30,30,32,0.62)', solid: '#121214', fill: 'rgba(255,255,255,0.08)',
  ink: '#F5F5F7', inverse: '#0A0A0C', muted: 'rgba(245,245,247,0.55)', line: 'rgba(255,255,255,0.10)', accent: '#3D7BFF',
  danger: '#FF453A', success: '#30D158', heroInk: '#141416', heroEdge: 'rgba(255,255,255,0.12)',
};
export type Palette = typeof lightPalette;
export type Tone = 'ink' | 'blue';
// Card and button fills. Every tone carries white type, so hero copy stays legible in both appearances.
export const ELECTRIC = '#0055E8';
export function toneFill(tone: Tone, c: Palette) { return tone === 'blue' ? ELECTRIC : c.heroInk; }
export const categorySymbols: Record<Expense['category'], SFSymbol> = {
  Food: 'fork.knife', Transport: 'tram.fill', Stay: 'bed.double.fill', Experiences: 'sparkles', Shopping: 'bag.fill', Other: 'square.grid.2x2.fill',
};
const liquid = isLiquidGlassAvailable();
const webBlur = Platform.OS === 'web' ? { overflow: 'hidden', backdropFilter: 'blur(24px) saturate(180%)' } as ViewStyle : null;

export function useTheme() {
  return useColorScheme() === 'dark' ? themes.dark : themes.light;
}
export function haptic(kind: 'tap' | 'select' | 'stamp' = 'tap') {
  if (Platform.OS !== 'ios') return;
  const feedback = kind === 'tap' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    : kind === 'stamp' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy) : Haptics.selectionAsync();
  void feedback.catch(() => undefined);
}
export function useSvgId() {
  return `g${useId().replace(/[^\w-]/g, '')}`;
}
export function T({ style, ...props }: TextProps) {
  const { s } = useTheme();
  return <Text {...props} style={[s.text, style]} />;
}
export function Title({ children }: { children: React.ReactNode }) {
  const { s } = useTheme();
  return <T accessibilityRole="header" style={s.title}>{children}</T>;
}
export function Label({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  const { s } = useTheme();
  return <T style={[s.label, light && { color: 'rgba(255,255,255,0.78)' }]}>{children}</T>;
}
export function Icon({ name, size = 20, color, fallback }: { name: SFSymbol; size?: number; color?: ColorValue; fallback?: string }) {
  const { c } = useTheme();
  if (Platform.OS !== 'ios') return fallback ? <Text style={{ fontSize: size, lineHeight: size * 1.2, color: color ?? c.ink }}>{fallback}</Text> : null;
  return <SymbolView name={name} size={size} tintColor={color ?? c.ink} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
}
export function Badge({ icon, color }: { icon: SFSymbol; color?: ColorValue }) {
  const { c, s } = useTheme();
  if (Platform.OS !== 'ios') return null;
  return <View style={[s.badge, { backgroundColor: color ?? c.ink }]}><Icon name={icon} size={15} color={color ? '#fff' : c.inverse} /></View>;
}
// A cool white highlight that makes solid cards read as lit glass rather than flat paint.
export function Sheen({ strength = 0.16 }: { strength?: number }) {
  const id = useSvgId();
  return <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id={id} cx="12%" cy="-10%" r="95%">
          <Stop offset={0} stopColor="#fff" stopOpacity={strength} /><Stop offset={1} stopColor="#fff" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={`${id}l`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset={0} stopColor="#fff" stopOpacity={strength * 0.35} /><Stop offset={0.5} stopColor="#fff" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
      <Rect width="100%" height="100%" fill={`url(#${id}l)`} />
    </Svg>
  </View>;
}
// Fixed frosted-grey canvas behind every page: a quiet vertical gradient, no hue.
export function Backdrop() {
  const { c } = useTheme();
  const id = useSvgId();
  return <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
    <Svg width="100%" height="100%">
      <Defs><LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
        {c.backdrop.map((color, i) => <Stop key={color} offset={i / (c.backdrop.length - 1)} stopColor={color} />)}
      </LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  </View>;
}
export function Glass({ style, interactive = false, tint, ...props }: ViewProps & { interactive?: boolean; tint?: ColorValue }) {
  const { s } = useTheme();
  if (liquid) return <GlassView {...props} isInteractive={interactive} tintColor={tint} style={[s.glass, style]} />;
  return <View {...props} style={[s.glass, s.glassFallback, webBlur, tint ? { backgroundColor: tint } : null, style]} />;
}
export function Card({ style, ...props }: ViewProps) {
  const { s } = useTheme();
  return <View {...props} style={[s.card, style]} />;
}
export function Hero({ style, children, tone = 'ink', ...props }: ViewProps & { tone?: Tone }) {
  const { c, s } = useTheme();
  return <View {...props} style={[s.card, s.hero, { backgroundColor: toneFill(tone, c), borderColor: c.heroEdge }, style]}>
    <Sheen strength={tone === 'ink' ? 0.14 : 0.24} />{children}
  </View>;
}
export function Group({ children }: { children: React.ReactNode }) {
  const { s } = useTheme();
  return <View style={[s.card, s.group]}>
    {React.Children.toArray(children).map((child, i) => <React.Fragment key={i}>{i > 0 && <View style={s.separator} />}{child}</React.Fragment>)}
  </View>;
}
export function ListRow({ icon, title, detail, onPress, destructive = false }: { icon?: SFSymbol; title: string; detail?: string; onPress: () => void; destructive?: boolean }) {
  const { c, s } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { haptic('select'); onPress(); }}
    style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}>
    {icon && <Badge icon={icon} color={destructive ? c.danger : undefined} />}
    <View style={{ flex: 1 }}><T style={destructive && { color: c.danger }}>{title}</T>{!!detail && <T style={s.muted}>{detail}</T>}</View>
    <Icon name="chevron.right" size={13} color={c.muted} fallback={'\u203a'} />
  </Pressable>;
}
export function Button({ title, onPress, secondary = false, destructive = false, disabled = false, loading = false, icon, testID, tone }: {
  title: string; onPress: () => void; secondary?: boolean; destructive?: boolean; disabled?: boolean; loading?: boolean; icon?: SFSymbol; testID?: string;
  /** Colour the primary button; default is solid ink (black in light, white in dark). */
  tone?: Tone;
}) {
  const { c, s } = useTheme();
  const off = disabled || loading;
  const fill = destructive ? c.danger : tone ? toneFill(tone, c) : c.ink;
  const fg = secondary ? destructive ? c.danger : c.ink : tone || destructive ? '#fff' : c.inverse;
  const content = loading ? <ActivityIndicator color={fg} />
    : <>{icon && <Icon name={icon} size={17} color={fg} />}<T style={[s.buttonText, { color: fg }]}>{title}</T></>;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: off, busy: loading }} testID={testID}
    disabled={off} onPress={() => { haptic(secondary ? 'select' : 'tap'); onPress(); }}
    style={({ pressed }) => ({ opacity: off ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
    {secondary ? <Glass interactive style={s.button}>{content}</Glass>
      : <View style={[s.button, s.clip, { backgroundColor: fill }]}>{tone && <Sheen strength={0.22} />}{content}</View>}
  </Pressable>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { c, s, dark } = useTheme();
  return <View style={{ gap: 6 }}><T style={[s.muted, { paddingHorizontal: 4 }]}>{label}</T>
    <TextInput autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="done" onSubmitEditing={Keyboard.dismiss}
      keyboardAppearance={dark ? 'dark' : 'light'} {...props} accessibilityLabel={label}
      placeholderTextColor={c.muted} selectionColor={c.accent} style={[s.field, props.style]} /></View>;
}
export function Toggle(props: SwitchProps) {
  const { c } = useTheme();
  return <Switch trackColor={{ true: c.accent }} {...props} />;
}
export function Page({ children, compact = false, scrollEnabled = true }: { children: React.ReactNode; compact?: boolean; scrollEnabled?: boolean }) {
  const { c, s } = useTheme();
  return <View style={{ flex: 1, backgroundColor: c.bg }}><Backdrop />
    <ScrollView style={{ flex: 1 }} scrollEnabled={scrollEnabled} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.page, compact && s.compact]}>{children}</ScrollView>
  </View>;
}
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const { c, s } = useTheme();
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={s.grabber} />
      <View style={s.sheetHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" hitSlop={8} onPress={() => { haptic('select'); onClose(); }}>
          <Glass interactive style={s.pill}><T style={[s.chipText, { color: c.accent }]}>Done</T></Glass>
        </Pressable>
      </View>
      {children}
    </SafeAreaView>
  </Modal>;
}
export function Chip({ title, selected, onPress, icon, leading }: { title: string; selected: boolean; onPress: () => void; icon?: SFSymbol; leading?: React.ReactNode }) {
  const { c, s } = useTheme();
  const content = <>{leading}{icon && <Icon name={icon} size={14} color={selected ? c.inverse : c.ink} />}<T style={[s.chipText, selected && { color: c.inverse }]}>{title}</T></>;
  return <Pressable onPress={() => { haptic('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ selected }}
    style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
    {selected ? <View style={[s.chip, { backgroundColor: c.ink }]}>{content}</View> : <Glass interactive style={s.chip}>{content}</Glass>}
  </Pressable>;
}
export function Orbit({ height = 120 }: { height?: number }) {
  const stroke = 'rgba(255,255,255,0.55)';
  return <Svg height={height} width="100%" viewBox="0 0 300 120" accessibilityElementsHidden>
    <Circle cx="150" cy="60" r="53" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="26" ry="53" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="53" ry="20" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="128" ry="29" rotation={-16} origin="150,60" fill="none" stroke={stroke} strokeWidth={1} />
    <Circle cx="250" cy="31" r="9" fill={ELECTRIC} />
    <Circle cx="58" cy="86" r="4" fill="#fff" opacity={0.8} />
  </Svg>;
}
export function TabIcon({ name, color }: { name: string; color: string }) {
  const paths: { [key: string]: string } = {
    Convert: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
    Trip: 'M4 7h16v14H4zM9 7V3h6v4M8 11v6m8-6v6',
    Passport: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9M12 3c-2.4 2.5-3.6 5.5-3.6 9s1.2 6.5 3.6 9',
    Settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  };
  return <Svg width={23} height={23} viewBox="0 0 24 24"><Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
function makeStyles(c: Palette) {
  const hairline = StyleSheet.hairlineWidth;
  return StyleSheet.create({
    text: { color: c.ink, fontSize: 16, lineHeight: 22 },
    title: { color: c.ink, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1 },
    subtitle: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
    label: { color: c.muted, fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase' },
    muted: { color: c.muted, fontSize: 13, lineHeight: 18 },
    small: { fontSize: 12, lineHeight: 16 },
    page: { padding: 20, paddingBottom: 40, gap: 14 },
    compact: { gap: 10, paddingTop: 8, paddingBottom: 16 },
    card: { backgroundColor: c.surface, borderRadius: 26, borderCurve: 'continuous', borderWidth: hairline, borderColor: c.line, padding: 18, gap: 10 },
    hero: { borderWidth: hairline, overflow: 'hidden', padding: 22 },
    group: { padding: 0, gap: 0, overflow: 'hidden' },
    separator: { height: hairline, backgroundColor: c.line, marginLeft: 16 },
    listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 52 },
    glass: { borderRadius: 22, borderCurve: 'continuous' },
    glassFallback: { backgroundColor: c.surface, borderWidth: hairline, borderColor: c.line },
    clip: { overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    button: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 12 },
    buttonText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
    pill: { minHeight: 36, borderRadius: 18, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    chip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
    chipText: { fontSize: 15, fontWeight: '600' },
    field: { borderRadius: 14, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: c.fill, color: c.ink, fontSize: 17, minHeight: 50 },
    amount: { color: c.ink, fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
    link: { color: c.accent, fontSize: 15, fontWeight: '600' },
    white: { color: '#fff' },
    badge: { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: c.line, marginTop: 8 },
    sheetHeader: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 4 },
  });
}
const themes = {
  light: { dark: false, c: lightPalette, s: makeStyles(lightPalette) },
  dark: { dark: true, c: darkPalette, s: makeStyles(darkPalette) },
};
