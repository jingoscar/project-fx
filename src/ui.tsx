import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useColorScheme,
  type ColorValue, type NativeScrollEvent, type NativeSyntheticEvent, type PressableProps, type StyleProp, type SwitchProps, type TextProps, type TextInputProps, type ViewProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeAreaView as ScreenSafeAreaView } from 'react-native-screens/experimental';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, { Easing, FadeIn, FadeInDown, ReduceMotion, cubicBezier, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import { HeaderHeightContext, HeaderShownContext } from '@react-navigation/elements';
import { NavigationContext } from '@react-navigation/native';
import type { Expense } from './domain';
import { ELECTRIC, alpha, shade } from './tint';

export { ELECTRIC } from './tint';

// Monochrome system: frosted grey canvas, ink and white type, one electric blue taken from the app icon's dot.
// Trips add a destination tint on their heroes and a faint glow at the top of their pages; app chrome never carries hue.
const lightPalette = {
  bg: '#ECECEF', backdrop: ['#F7F7F9', '#E9E9EC', '#DEDEE2'], surface: 'rgba(255,255,255,0.66)', solid: '#FFFFFF', fill: 'rgba(10,10,12,0.06)',
  ink: '#0A0A0C', inverse: '#FFFFFF', muted: 'rgba(10,10,12,0.52)', line: 'rgba(10,10,12,0.10)', accent: '#0055E8',
  danger: '#FF3B30', success: '#34C759', warning: '#C93400', heroInk: '#0A0A0C', heroEdge: 'rgba(255,255,255,0)',
  depth: '0 1px 2px rgba(10,10,12,0.04), 0 10px 28px rgba(10,10,12,0.06)',
};
const darkPalette: Palette = {
  bg: '#000000', backdrop: ['#1A1A1C', '#0B0B0C', '#000000'], surface: 'rgba(30,30,32,0.62)', solid: '#121214', fill: 'rgba(255,255,255,0.08)',
  ink: '#F5F5F7', inverse: '#0A0A0C', muted: 'rgba(245,245,247,0.55)', line: 'rgba(255,255,255,0.10)', accent: '#3D7BFF',
  danger: '#FF453A', success: '#30D158', warning: '#FF9F0A', heroInk: '#141416', heroEdge: 'rgba(255,255,255,0.12)',
  depth: '0 1px 2px rgba(0,0,0,0.5)',
};
export type Palette = typeof lightPalette;
// Poppins carries the brand on titles and amounts; body copy stays in the system face for Dynamic Type legibility.
export const fonts = {
  regular: 'Poppins-Regular', medium: 'Poppins-Medium', semibold: 'Poppins-SemiBold', bold: 'Poppins-Bold',
} as const;
export const fontFiles = {
  [fonts.regular]: require('../assets/fonts/Poppins-Regular.ttf'),
  [fonts.medium]: require('../assets/fonts/Poppins-Medium.ttf'),
  [fonts.semibold]: require('../assets/fonts/Poppins-SemiBold.ttf'),
  [fonts.bold]: require('../assets/fonts/Poppins-Bold.ttf'),
};
// Motion tokens (Emil Kowalski / Apple): strong ease-out for UI, never ease-in.
export const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
// Occasional entrances only (banners, story chapters, first run). Reduced motion keeps the fade and drops the travel.
export function enter(reduced: boolean, delay = 0) {
  return (reduced ? FadeIn.duration(200) : FadeInDown.duration(320).easing(easeOut).withInitialValues({ transform: [{ translateY: 12 }] }))
    .delay(delay).reduceMotion(ReduceMotion.Never);
}
export const categorySymbols: Record<Expense['category'], SFSymbol> = {
  Food: 'fork.knife', Transport: 'tram.fill', Stay: 'bed.double.fill', Experiences: 'sparkles', Shopping: 'bag.fill', Other: 'square.grid.2x2.fill',
};
// Apple system hues, spread around the wheel so neighbouring segments never read as one.
export const categoryColors: Record<Expense['category'], string> = {
  Food: '#FF9500', Transport: '#007AFF', Stay: '#5856D6', Experiences: '#FF2D55', Shopping: '#34C759', Other: '#8E8E93',
};
const liquid = isLiquidGlassAvailable();
const webBlur = Platform.OS === 'web' ? { overflow: 'hidden', backdropFilter: 'blur(24px) saturate(180%)' } as ViewStyle : null;

export function useTheme() {
  const system = useColorScheme();
  const forced = useContext(SchemeContext);
  return (forced ?? system) === 'dark' ? themes.dark : themes.light;
}
const SchemeContext = React.createContext<'dark' | null>(null);
// Anything drawn on an always-dark surface (heroes, the intro) must theme as dark, whatever the system setting.
export function DarkSurface({ children }: { children: React.ReactNode }) {
  return <SchemeContext.Provider value="dark">{children}</SchemeContext.Provider>;
}
export function haptic(kind: 'tap' | 'select' | 'stamp' | 'success' = 'tap') {
  if (Platform.OS !== 'ios') return;
  const feedback = kind === 'tap' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    : kind === 'stamp' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      : kind === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.selectionAsync();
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
// Press feedback for every custom pressable: scale on press-in (instant acknowledgement), commit on press-out.
// A Reanimated CSS transition keeps it interruptible and off the JS thread; reduced motion swaps the scale for a dim.
export function Press({ style, scale = 0.97, disabled, children, onPressIn, onPressOut, ...props }: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>; scale?: number; children: React.ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const down = pressed && !disabled;
  return <Pressable {...props} disabled={disabled} pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }} style={style}
    onPressIn={e => { setPressed(true); onPressIn?.(e); }} onPressOut={e => { setPressed(false); onPressOut?.(e); }}>
    <Animated.View style={[{ flexGrow: 1, transform: [{ scale: down && !reduced ? scale : 1 }], opacity: disabled ? 0.45 : down && reduced ? 0.7 : 1,
      transitionProperty: ['transform', 'opacity'], transitionDuration: 140, transitionTimingFunction: EASE_OUT }]}>{children}</Animated.View>
  </Pressable>;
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
  const { s, dark } = useTheme();
  if (liquid) return <GlassView {...props} isInteractive={interactive} tintColor={tint} colorScheme={dark ? 'dark' : 'light'} style={[s.glass, style]} />;
  return <View {...props} style={[s.glass, s.glassFallback, webBlur, tint ? { backgroundColor: tint } : null, style]} />;
}
export function Card({ style, ...props }: ViewProps) {
  const { s } = useTheme();
  return <View {...props} style={[s.card, style]} />;
}
// The lit, coloured surface of the app. Ink by default; a trip passes its destination tint for a gradient and a coloured shadow.
// The shadow lives on an outer wrapper because the inner surface clips its sheen with overflow: hidden.
export function Hero({ style, children, tint, image, ...props }: ViewProps & { tint?: string; image?: string }) {
  const { c, s, dark } = useTheme();
  const glow = tint && !dark ? `0 14px 34px ${alpha(tint, 0.3)}` : c.depth;
  return <View style={{ borderRadius: 26, borderCurve: 'continuous', boxShadow: glow }}>
    <View {...props} style={[s.card, s.hero, { backgroundColor: tint ?? c.heroInk, borderColor: c.heroEdge },
      tint && Platform.OS !== 'web' ? { experimental_backgroundImage: `linear-gradient(155deg, ${tint} 0%, ${shade(tint)} 100%)` } : null, style]}>
      {image && <Image source={{ uri: image }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />}
      {/* A scrim keeps the white type legible over any photo; a missing file just shows the tint underneath. */}
      {image && <View style={[StyleSheet.absoluteFill, Platform.OS === 'web' ? { backgroundColor: 'rgba(0,0,0,0.45)' }
        : { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.6) 100%)' }]} />}
      <DarkSurface><Sheen strength={tint ? 0.24 : 0.14} />{children}</DarkSurface>
    </View>
  </View>;
}
export function Group({ children }: { children: React.ReactNode }) {
  const { s } = useTheme();
  return <View style={[s.card, s.group]}>
    {React.Children.toArray(children).map((child, i) => <React.Fragment key={i}>{i > 0 && <View style={s.separator} />}{child}</React.Fragment>)}
  </View>;
}
export function ListRow({ icon, title, detail, onPress, destructive = false, trailing }: {
  icon?: SFSymbol; title: string; detail?: string; onPress: () => void; destructive?: boolean; trailing?: React.ReactNode;
}) {
  const { c, s } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { haptic('select'); onPress(); }}
    style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}>
    {icon && <Badge icon={icon} color={destructive ? c.danger : undefined} />}
    <View style={{ flex: 1 }}><T style={destructive && { color: c.danger }}>{title}</T>{!!detail && <T style={s.muted}>{detail}</T>}</View>
    {trailing}
    <Icon name="chevron.right" size={13} color={c.muted} fallback={'\u203a'} />
  </Pressable>;
}
export function Button({ title, onPress, secondary = false, destructive = false, disabled = false, loading = false, icon, testID, tint }: {
  /** Return a promise to show a spinner on this button until it settles. */
  title: string; onPress: () => void | Promise<unknown>; secondary?: boolean; destructive?: boolean; disabled?: boolean; loading?: boolean; icon?: SFSymbol; testID?: string;
  /** Colour the primary button; default is solid ink (black in light, white in dark). */
  tint?: string;
}) {
  const { c, s } = useTheme();
  const [pending, setPending] = useState(false);
  loading ||= pending;
  const off = disabled || loading;
  const fill = destructive ? c.danger : tint ?? c.ink;
  const fg = secondary ? destructive ? c.danger : c.ink : tint || destructive ? '#fff' : c.inverse;
  const content = loading ? <ActivityIndicator color={fg} />
    : <>{icon && <Icon name={icon} size={17} color={fg} />}<T style={[s.buttonText, { color: fg }]}>{title}</T></>;
  return <Press accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: off, busy: loading }} testID={testID}
    disabled={off} onPress={() => {
      haptic(secondary ? 'select' : 'tap');
      const result = onPress();
      if (result) { setPending(true); void result.finally(() => setPending(false)); }
    }}>
    {secondary ? <Glass interactive style={s.button}>{content}</Glass>
      : <View style={[s.button, s.clip, { backgroundColor: fill }]}>{tint && <Sheen strength={0.22} />}{content}</View>}
  </Press>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { c, s, dark } = useTheme();
  return <View style={{ gap: 6 }}><T style={[s.muted, { paddingHorizontal: 4 }]}>{label}</T>
    <TextInput autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="done" onSubmitEditing={Keyboard.dismiss}
      keyboardAppearance={dark ? 'dark' : 'light'} placeholder={props.keyboardType === 'decimal-pad' ? '0' : undefined} {...props} accessibilityLabel={label}
      placeholderTextColor={c.muted} selectionColor={c.accent} style={[s.field, props.style]} /></View>;
}
export function Toggle(props: SwitchProps) {
  const { c } = useTheme();
  return <Switch trackColor={{ true: c.accent }} {...props} />;
}
// Progress toward a limit. The fill is absolutely positioned and childless, so animating its width re-lays-out nothing else
// and keeps the rounded end that scaleX would smear. CSS transitions never play on mount: only a real change moves it.
export function Meter({ value, color, track, height = 8, label }: { value: number; color: ColorValue; track?: ColorValue; height?: number; label?: string }) {
  const { c } = useTheme();
  const pct = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    style={{ height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: track ?? c.fill }}>
    <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, borderRadius: height / 2, backgroundColor: color,
      transitionProperty: 'width', transitionDuration: 420, transitionTimingFunction: EASE_OUT }} />
  </View>;
}
export function Stat({ label, value, light = false }: { label: string; value: string; light?: boolean }) {
  const { s } = useTheme();
  return <View style={{ flex: 1, gap: 2 }}>
    <T numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[s.stat, light && s.white]}>{value}</T>
    <T numberOfLines={1} style={[s.muted, { fontSize: 12, lineHeight: 16 }, light && { color: 'rgba(255,255,255,0.78)' }]}>{label}</T>
  </View>;
}
// The small capsule that marks a Pro-only surface.
export function ProTag({ light = false }: { light?: boolean }) {
  const { c, s } = useTheme();
  return <View style={[s.proTag, { backgroundColor: light ? 'rgba(255,255,255,0.2)' : alpha(ELECTRIC, 0.12) }]}>
    <Icon name="sparkles" size={10} color={light ? '#fff' : c.accent} />
    <T style={[s.proTagText, { color: light ? '#fff' : c.accent }]}>PRO</T>
  </View>;
}
// Sheets paint one continuous gradient themselves; pages inside them stay transparent so no seams show.
const InSheet = createContext(false);
export function Page({ children, compact = false, scrollEnabled = true, tint, fixed = false }: {
  children: React.ReactNode; compact?: boolean; scrollEnabled?: boolean; tint?: string;
  /** Fills the screen without scrolling, laid out between the header and the tab bar. */
  fixed?: boolean;
}) {
  const { c, s, dark } = useTheme();
  const inSheet = useContext(InSheet);
  // Modals inherit the screen's header context, so ignore it inside a sheet.
  const underHeader = useContext(HeaderShownContext) && Platform.OS === 'ios' && !inSheet;
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const navigation = useContext(NavigationContext);
  const scroller = useRef<ScrollView>(null);
  // Null until the page first scrolls: an untouched page is at its true top, which under the header is negative, not 0.
  const offset = useRef<number | null>(null);
  const top = useRef(0);
  // True top of the content: under a translucent native header that's -header height, not 0.
  top.current = underHeader ? -headerHeight : 0;
  const tabRoot = !inSheet && !fixed && navigation?.getState()?.type === 'tab';
  useEffect(() => {
    if (!tabRoot || !navigation) return;
    const toTop = (animated: boolean) => scroller.current?.scrollTo({ y: top.current, animated });
    // React Native re-attaches a tab's ScrollView and clamps its saved offset to the raw inset (0), which lands
    // the page a header-height down. Put pages left at the top back at the true top; scrolled pages keep their place.
    let wasAtTop = true;
    const subs = [
      navigation.addListener('tabPress' as never, () => { if (navigation.isFocused()) toTop(true); }),
      navigation.addListener('blur', () => { wasAtTop = offset.current === null || offset.current <= top.current + 4; }),
      navigation.addListener('focus', () => { if (wasAtTop) requestAnimationFrame(() => toTop(false)); }),
      navigation.addListener('transitionEnd' as never, () => { if (wasAtTop && navigation.isFocused()) toTop(false); }),
    ];
    return () => subs.forEach(unsubscribe => unsubscribe());
  }, [tabRoot, navigation]);
  // iOS walks each first child to find the ScrollView that collapses large titles and drives the frosted scroll edge,
  // so on native the ScrollView must be the page's only child: the grey gradient is the root view's own background.
  // (Fabric mounts children in zIndex order, so a sibling backdrop would be found first and break the header.)
  const native = Platform.OS !== 'web';
  // The throttled onScroll can skip the last position of a fling, so the drag and momentum ends record it too.
  const track = tabRoot ? (e: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = e.nativeEvent.contentOffset.y; } : undefined;
  const stops = tint ? [`${alpha(tint, dark ? 0.3 : 0.14)} 0%`, `${c.backdrop[0]} 36%`, `${c.backdrop[1]} 70%`, `${c.backdrop[2]} 100%`] : c.backdrop;
  return <View style={inSheet ? { flex: 1 } : { flex: 1, backgroundColor: c.bg, experimental_backgroundImage: native ? `linear-gradient(to bottom, ${stops.join(', ')})` : undefined }}>
    {!native && !inSheet && <Backdrop />}
    {/* Insets come from the screen itself, so they include the native tab bar, not just the home indicator. */}
    {fixed ? <ScreenSafeAreaView edges={{ bottom: true }} style={[s.page, compact && s.compact, { flex: 1 }, underHeader && { paddingTop: headerHeight + 6 }]}>{children}</ScreenSafeAreaView>
      : <ScrollView ref={scroller} style={{ flex: 1 }} scrollEnabled={scrollEnabled}
        onScroll={track} onScrollEndDrag={track} onMomentumScrollEnd={track} scrollEventThrottle={tabRoot ? 32 : undefined} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.page, compact && s.compact, underHeader && { paddingTop: 6 }, inSheet && { paddingTop: 0 }]}>{children}</ScrollView>}
  </View>;
}
export function Sheet({ visible, onClose, onDismiss, children }: { visible: boolean; onClose: () => void; onDismiss?: () => void; children: React.ReactNode }) {
  const { c, s } = useTheme();
  const native = Platform.OS !== 'web';
  // iOS: no bottom edge, so content scrolls under the home indicator instead of stopping at a hard line.
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView edges={native ? [] : ['top', 'bottom']}
      style={{ flex: 1, backgroundColor: c.bg, experimental_backgroundImage: native ? `linear-gradient(to bottom, ${c.backdrop.join(', ')})` : undefined }}>
      {!native && <Backdrop />}
      <View style={s.grabber} />
      {/* Native sheets dismiss by swipe; web has no swipe, so it keeps an explicit close. */}
      {Platform.OS === 'web' && <View style={s.sheetHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" hitSlop={8} onPress={() => { haptic('select'); onClose(); }}>
          <Glass interactive style={s.pill}><T style={[s.chipText, { color: c.accent }]}>Done</T></Glass>
        </Pressable>
      </View>}
      <InSheet.Provider value>{children}</InSheet.Provider>
    </SafeAreaView>
  </Modal>;
}
export function Chip({ title, selected, onPress, icon, leading, tint }: { title: string; selected: boolean; onPress: () => void; icon?: SFSymbol; leading?: React.ReactNode; tint?: string }) {
  const { c, s } = useTheme();
  const onText = tint ? '#fff' : c.inverse;
  const content = <>{leading}{icon && <Icon name={icon} size={14} color={selected ? onText : c.ink} />}<T style={[s.chipText, selected && { color: onText }]}>{title}</T></>;
  return <Press onPress={() => { haptic('select'); onPress(); }} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ selected }}>
    {selected ? <View style={[s.chip, { backgroundColor: tint ?? c.ink }]}>{content}</View> : <Glass interactive style={s.chip}>{content}</Glass>}
  </Press>;
}
export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; title: string }[]; value: V; onChange: (value: V) => void }) {
  const { c, s, dark } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex(o => o.value === value));
  const segment = width / options.length;
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!segment) return;
    x.value = placed.current && !reduced ? withTiming(index * segment, { duration: 240, easing: easeOut }) : index * segment;
    placed.current = true;
  }, [index, segment, reduced]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <View accessibilityRole="tablist" style={{ padding: 3, borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.fill }}>
    <View style={{ flexDirection: 'row' }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {!!segment && <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, width: segment, borderRadius: 17, borderCurve: 'continuous',
        backgroundColor: dark ? 'rgba(255,255,255,0.16)' : c.solid, boxShadow: dark ? undefined : '0 1px 3px rgba(10,10,12,0.12)' }, thumb]} />}
      {options.map(o => <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: o.value === value }}
        onPress={() => { if (o.value !== value) { haptic('select'); onChange(o.value); } }}
        style={{ flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center' }}>
        <T numberOfLines={1} style={[s.chipText, { fontWeight: o.value === value ? '600' : '500' }]}>{o.title}</T>
      </Pressable>)}
    </View>
  </View>;
}
export function Orbit({ height = 120 }: { height?: number }) {
  const stroke = 'rgba(255,255,255,0.55)';
  return <Svg height={height} width="100%" viewBox="0 0 300 120" accessibilityElementsHidden>
    <Circle cx="150" cy="60" r="53" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="26" ry="53" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="53" ry="20" fill="none" stroke={stroke} strokeWidth={1} />
    <Ellipse cx="150" cy="60" rx="128" ry="29" rotation={-16} origin="150,60" fill="none" stroke={stroke} strokeWidth={1} />
    <Circle cx="250" cy="31" r="9" fill="#fff" />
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
    // Display type: Poppins with negative tracking that tightens as size grows; no fontWeight, the face carries it.
    title: { color: c.ink, fontFamily: fonts.semibold, fontSize: 32, lineHeight: 40, letterSpacing: -1 },
    display: { color: c.ink, fontFamily: fonts.semibold, fontSize: 40, lineHeight: 46, letterSpacing: -1.4 },
    heading: { color: c.ink, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28, letterSpacing: -0.4 },
    subtitle: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
    label: { color: c.muted, fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
    muted: { color: c.muted, fontSize: 13, lineHeight: 18 },
    small: { fontSize: 12, lineHeight: 16 },
    page: { padding: 20, paddingBottom: 40, gap: 14 },
    compact: { gap: 10, paddingTop: 8, paddingBottom: 16 },
    card: { backgroundColor: c.surface, borderRadius: 26, borderCurve: 'continuous', borderWidth: hairline, borderColor: c.line, padding: 18, gap: 10, boxShadow: c.depth },
    hero: { borderWidth: hairline, overflow: 'hidden', padding: 22, boxShadow: undefined },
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
    amount: { color: c.ink, fontFamily: fonts.semibold, fontSize: 40, lineHeight: 50, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
    stat: { color: c.ink, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 28, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
    link: { color: c.accent, fontSize: 15, fontWeight: '600' },
    white: { color: '#fff' },
    badge: { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    proTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11, alignSelf: 'flex-start' },
    proTagText: { fontFamily: fonts.semibold, fontSize: 10, lineHeight: 14, letterSpacing: 0.8 },
    grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: c.line, marginTop: 8, marginBottom: 12 },
    sheetHeader: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 4 },
  });
}
const themes = {
  light: { dark: false, c: lightPalette, s: makeStyles(lightPalette) },
  dark: { dark: true, c: darkPalette, s: makeStyles(darkPalette) },
};
