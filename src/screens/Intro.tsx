import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, Extrapolation, FadeIn, LinearTransition, interpolate, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler,
  useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import type { Currency } from '../domain';
import { countries, countryCodes, unclaimedLand } from '../data/world';
import { patchPreferences } from '../data/repository';
import { useModelContext } from '../model';
import { useAction } from '../useAction';
import { AppleSignIn, canPromoteSignIn } from '../components/AppleSignIn';
import { ParticleShape, type ParticleShapeSpec } from '../particles';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ActionError, DarkSurface, EASE_OUT, Icon, Press, ProTag, T, enter, fonts, haptic } from '../ui';

const INK = '#0A0A0C';
const GOLD = '#F2B53A';
const rr = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` +
  `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const glyphs: ParticleShapeSpec[] = [
  { kind: 'text', text: 'Convert.', weight: 'bold' },
  { kind: 'text', text: '\u00a5\u20ac$', weight: 'bold', tracking: -0.02 },
  { kind: 'path', evenOdd: true, d: `${rr(10, 60, 180, 130, 22)}M70 60V40Q70 24 86 24H114Q130 24 130 40V60H116V42Q116 38 112 38H88Q84 38 84 42V60Z${rr(50, 74, 12, 102, 6)}${rr(138, 74, 12, 102, 6)}` },
  { kind: 'path', d: [unclaimedLand, ...countryCodes.map(code => countries[code].path ?? '')].join('') },
  { kind: 'path', d: `${rr(0, 0, 200, 90, 22)}${rr(0, 106, 92, 92, 22)}${rr(108, 106, 92, 92, 22)}` },
  { kind: 'path', evenOdd: true, d: `${rr(20, 92, 160, 118, 26)}M48 92V64A52 52 0 0 1 152 64V92H128V64A28 28 0 0 0 72 64V92Z` +
    'M100 125A15 15 0 0 1 108 152.7L112 180H88L92 152.7A15 15 0 0 1 100 125Z' },
];
const slides: { eyebrow: string; title: string; body: string; pro?: boolean }[] = [
  { eyebrow: 'Welcome to Pouchy', title: 'New places.\nFamiliar prices.', body: 'Your little travel buddy for prices abroad and every trip expense.' },
  { eyebrow: 'Convert', title: 'The price on the tag,\nin your money.', body: 'Type it once and see it at the daily reference rate.' },
  { eyebrow: 'Trips', title: 'Every purchase,\nin one place.', body: 'Log as you go, set a budget, and always know what\u2019s left.' },
  { eyebrow: 'Passport', title: 'Watch your world\nfill in.', body: 'Every country you visit lights up on your map.', pro: true },
  { eyebrow: 'Widgets', title: 'Your rate, one\nglance away.', body: 'Put a saved rate or a trip on your Home Screen. One tap takes you straight in.' },
  { eyebrow: 'Privacy', title: 'Yours, and only\nyours.', body: 'Convert without an account. Sign in with Apple to keep trips and expenses, backed up to your account. No bank, no tracking.' },
];
const LAST = slides.length;

export function Intro() {
  return <DarkSurface><Stage /></DarkSurface>;
}
// First run: a full-bleed dark stage where the particle logo morphs into each slide's idea as you swipe.
function Stage() {
  const model = useModelContext();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);
  const [home, setHome] = useState<Currency>(model.preferences.home);
  const [pressed, setPressed] = useState(false);
  const [account, setAccount] = useState(false);
  const finishTask = useAction('storage');
  const [signingIn, setSigningIn] = useState(false);
  const busy = finishTask.pending || signingIn;
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const { width } = size;
  const stageTop = insets.top + 52;
  // Leave room for the tallest slide's copy (the currency picker) plus the footer, so short phones shrink the art, not the form.
  const stage = Math.round(Math.max(160, Math.min(380, size.height * 0.42, size.height - stageTop - insets.bottom - 370)));
  const shapes = useMemo(() => [...glyphs, { kind: 'text', text: home, weight: 'bold' } as const], [home]);

  const onScroll = useAnimatedScrollHandler(e => { scrollX.value = e.contentOffset.x; });
  // The glyph changes as the page crosses halfway, so the morph follows the finger instead of waiting for the snap.
  useAnimatedReaction(() => (width ? Math.min(LAST, Math.max(0, Math.round(scrollX.value / width))) : 0),
    (next, previous) => { if (next !== previous) scheduleOnRN(setPage, next); }, [width]);
  const skipStyle = useAnimatedStyle(() => ({ opacity: width ? interpolate(scrollX.value / width, [LAST - 1, LAST], [1, 0], Extrapolation.CLAMP) : 1 }));

  function go(to: number) {
    scheduleOnUI((x: number) => { 'worklet'; scrollTo(scroller, x, 0, true); }, to * width);
  }
  function next() {
    haptic('tap');
    if (page < LAST) go(page + 1);
    else if (!account && canPromoteSignIn(model.namespace)) setAccount(true);
    else finish();
  }
  function finish() {
    void finishTask.run(() => model.updatePreferences({ home, onboarded: true }));
  }
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (Math.round(w) !== size.width || Math.round(h) !== size.height) setSize({ width: Math.round(w), height: Math.round(h) });
  };
  const label = page < LAST ? 'Continue' : 'Get started';

  return <View style={{ flex: 1 }} onLayout={onLayout}>
    <StatusBar style="light" />
    {/* The launch screen is black, so the stage is simply there: fading it in would flash the page colour first. */}
    <View style={[StyleSheet.absoluteFill, styles.stage]} />
    {width > 0 && <>
      <View style={{ position: 'absolute', top: stageTop, left: 0, right: 0, height: stage, pointerEvents: 'none' }}>
        <ParticleShape shape={shapes[account ? 5 : page]} height={stage} interactive={false} density={1.5} maxParticles={3600}
          {...(page === 0 ? { color: GOLD, accessibilityLabel: 'Convert.' } : {})} />
      </View>
      {account ? <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, paddingTop: stageTop + stage + 8, paddingHorizontal: 28, gap: 10 }}>
        <T style={styles.eyebrow}>Account</T>
        <T accessibilityRole="header" style={styles.title}>Keep it safe{'\n'}everywhere.</T>
        <T style={styles.body}>Sign in to back up your trips and sync them to your other devices. You can do this later in Settings.</T>
      </Animated.View> : <Animated.ScrollView ref={scroller} horizontal pagingEnabled bounces showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16}
        decelerationRate="fast" keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
        {slides.map((slide, i) => <Slide key={slide.eyebrow} index={i} scrollX={scrollX} width={width} top={stageTop + stage + 8} reduced={reduced}>
          <View style={styles.eyebrowRow}><T style={styles.eyebrow}>{slide.eyebrow}</T>{slide.pro && <ProTag light />}</View>
          <T accessibilityRole="header" style={styles.title}>{slide.title}</T>
          <T style={styles.body}>{slide.body}</T>
        </Slide>)}
        <Slide index={LAST} scrollX={scrollX} width={width} top={stageTop + stage + 8} reduced={reduced}>
          <T style={styles.eyebrow}>Get started</T>
          <T accessibilityRole="header" style={styles.title}>Where{'\u2019'}s home?</T>
          <T style={styles.body}>Totals show in this currency. You can change it any time in Settings.</T>
          <View style={{ marginTop: 6 }}>
            <CurrencyPicker label="Your home currency" value={home} onChange={setHome} />
          </View>
        </Slide>
      </Animated.ScrollView>}
      <Animated.View entering={enter(reduced, 640)} style={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 16, gap: 22 }}>
        {!account && <Animated.View layout={glide} style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: LAST + 1 }, (_, i) => <Dot key={i} index={i} scrollX={scrollX} width={width} />)}
        </Animated.View>}
        <Animated.View layout={glide} style={{ gap: 12 }}>
        {account ? <Animated.View entering={FadeIn.duration(220)} style={{ gap: 4 }}>
          <AppleSignIn onPendingChange={setSigningIn} onSignedIn={id => Promise.all(['guest', id].map(space => patchPreferences(space, { home, onboarded: true })))} />
          <Pressable accessibilityRole="button" accessibilityLabel="Not now" disabled={busy} aria-busy={busy} aria-disabled={busy} hitSlop={4} onPress={() => { haptic('select'); finish(); }}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <T style={styles.skip}>Not now</T>}
          </Pressable>
        </Animated.View> : <Press accessibilityRole="button" accessibilityLabel={label} accessibilityHint={`Page ${page + 1} of ${LAST + 1}`} disabled={busy} aria-busy={busy} aria-disabled={busy}
          onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} onPress={next}>
          <View style={styles.cta}>
            {busy ? <ActivityIndicator color={INK} /> : <>
              <T style={styles.ctaText}>{label}</T>
              <Animated.View style={{ transform: [{ translateX: pressed && !reduced ? 4 : 0 }], transitionProperty: 'transform', transitionDuration: 160, transitionTimingFunction: EASE_OUT }}>
                <Icon name="arrow.right" size={16} color={INK} fallback={'\u2192'} />
              </Animated.View>
            </>}
          </View>
        </Press>}
        <ActionError error={finishTask.error} />
        </Animated.View>
      </Animated.View>
      <Animated.View entering={FadeIn.duration(300).delay(640)} style={{ position: 'absolute', top: insets.top + 4, right: 12, pointerEvents: page < LAST && !account ? 'auto' : 'none' }}>
        <Animated.View style={skipStyle}>
          <Pressable accessibilityRole="button" accessibilityLabel="Skip to setup" hitSlop={8} onPress={() => { haptic('select'); go(LAST); }}
            style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
            <T style={styles.skip}>Skip</T>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </>}
  </View>;
}
// Each slide's copy fades and trails the page slightly, tracking the finger 1:1 rather than animating after the snap.
function Slide({ index, scrollX, width, top, reduced, children }: { index: number; scrollX: SharedValue<number>; width: number; top: number; reduced: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    const d = scrollX.value / width - index;
    return { opacity: interpolate(d, [-1, 0, 1], [0, 1, 0], Extrapolation.CLAMP), transform: [{ translateX: reduced ? 0 : d * width * 0.3 }] };
  });
  return <View style={{ width, paddingTop: top, paddingHorizontal: 28 }}>
    <Animated.View entering={index === 0 ? enter(reduced, 480) : undefined}>
      <Animated.View style={[{ gap: 10 }, style]}>{children}</Animated.View>
    </Animated.View>
  </View>;
}
function Dot({ index, scrollX, width }: { index: number; scrollX: SharedValue<number>; width: number }) {
  const style = useAnimatedStyle(() => {
    const d = Math.abs(scrollX.value / width - index);
    return { width: interpolate(d, [0, 1], [22, 6], Extrapolation.CLAMP), opacity: interpolate(d, [0, 1], [1, 0.35], Extrapolation.CLAMP) };
  });
  return <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' }, style]} />;
}
const styles = StyleSheet.create({
  stage: { backgroundColor: '#0B0B0C', experimental_backgroundImage: 'linear-gradient(to bottom, #1A1A1C 0%, #0B0B0C 55%, #000000 100%)' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { color: 'rgba(255,255,255,0.6)', fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 32, lineHeight: 38, letterSpacing: -1 },
  body: { color: 'rgba(255,255,255,0.72)', fontSize: 16, lineHeight: 22 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 6 },
  cta: { minHeight: 56, borderRadius: 28, borderCurve: 'continuous', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: INK, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  skip: { color: 'rgba(255,255,255,0.72)', fontSize: 16, lineHeight: 22, fontWeight: '600' },
});
const glide = LinearTransition.duration(260).easing(Easing.bezier(0.23, 1, 0.32, 1));
