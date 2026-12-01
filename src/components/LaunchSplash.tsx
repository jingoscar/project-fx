import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import Animated, { Easing, FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import type { Currency } from '../domain';
import { launchTarget } from '../launch';
import { fonts, useSvgId } from '../ui';

// A gold price tag drops in on its string, rolls through foreign currencies to your own,
// then shrinks onto Convert's converted amount as the black stage lifts. Cold launches only.
const GOLD_TOP = '#FFC94D';
const GOLD = '#F2B53A';
const INK = '#0A0A0C';
const TAG_W = 128;
const TAG_H = 168;
const HOLE_Y = 34;
const FOREIGN = ['\u00a5', '\u20ac', '\u00a3', '\u0e3f'];
export const SPLASH = { roll: 110, hold: 620, exit: 280, cap: 2500, fade: 200 } as const;
const curve = Easing.bezier(0.23, 1, 0.32, 1);
const never = ReduceMotion.Never;
// One play per app process: an error-boundary remount or account switch must not replay it.
let played = false;

export function LaunchSplash({ decision, ready, home }: { decision: 'play' | 'skip' | null; ready: boolean; home: Currency }) {
  const reduced = useReducedMotion();
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [gone, setGone] = useState(played);
  const [symbol, setSymbol] = useState(reduced ? FOREIGN.length : 0);
  const [settled, setSettled] = useState(false);
  const started = useRef<number | null>(null);
  const leaving = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const overlay = useRef<View>(null);
  const origin = useRef({ x: 0, y: 0 });
  const stringLength = Math.round(Math.max(80, height * 0.44 - TAG_H / 2));
  const travel = stringLength + TAG_H + 40;
  const drop = useSharedValue(reduced ? 0 : -travel);
  const swing = useSharedValue(reduced ? 0 : -16);
  const stage = useSharedValue(1);
  const tag = useSharedValue(reduced ? 1 : 0);
  const thread = useSharedValue(1);
  const fly = { x: useSharedValue(0), y: useSharedValue(0), scale: useSharedValue(1) };
  const after = (ms: number, run: () => void) => { timers.current.push(setTimeout(run, ms)); };
  useEffect(() => { played = true; return () => timers.current.forEach(clearTimeout); }, []);

  function finish(fast = false) {
    if (leaving.current) return;
    leaving.current = true;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const duration = fast || reduced || decision !== 'play' ? SPLASH.fade : SPLASH.exit;
    const into = launchTarget();
    if (!fast && !reduced && decision === 'play' && into) {
      // Land the tag's centre on the visible number, which is right-aligned in its row.
      const spot = { x: into.x - origin.current.x + into.width - Math.min(into.width, 140) / 2, y: into.y - origin.current.y + into.height / 2 };
      const ease = { duration, easing: curve, reduceMotion: never };
      swing.set(withTiming(0, { duration: 160, easing: curve, reduceMotion: never }));
      fly.x.set(withTiming(spot.x - width / 2, ease));
      fly.y.set(withTiming(spot.y - (stringLength + TAG_H / 2), ease));
      fly.scale.set(withTiming(Math.min(1, into.height / TAG_H) * 0.9, ease));
      tag.set(withDelay(duration * 0.35, withTiming(0, { duration: duration * 0.65, easing: curve, reduceMotion: never })));
    } else tag.set(withTiming(0, { duration, easing: curve, reduceMotion: never }));
    thread.set(withTiming(0, { duration: 120, reduceMotion: never }));
    stage.set(withTiming(0, { duration, easing: curve, reduceMotion: never }));
    after(duration + 20, () => setGone(true));
  }

  useEffect(() => {
    if (gone || decision === null || started.current !== null) return;
    started.current = Date.now();
    if (decision === 'skip') { finish(); return; }
    if (!reduced) {
      tag.set(withTiming(1, { duration: 120, reduceMotion: never }));
      drop.set(withSpring(0, { duration: 380, dampingRatio: 0.85, reduceMotion: never }));
      swing.set(withSpring(0, { duration: 760, dampingRatio: 0.5, reduceMotion: never }));
      FOREIGN.forEach((_, i) => after(SPLASH.roll * (i + 1), () => setSymbol(i + 1)));
    }
    after(reduced ? SPLASH.hold / 2 : SPLASH.hold, () => setSettled(true));
    // Never hide a slow or failed load behind the brand: past the cap, reveal whatever is underneath.
    after(SPLASH.cap, () => finish());
  }, [decision, gone]);
  useEffect(() => { if (settled && ready) finish(); }, [settled, ready]);

  const stageStyle = useAnimatedStyle(() => ({ opacity: stage.get() }));
  const hanger = useAnimatedStyle(() => ({ transform: [{ translateY: drop.get() }, { rotate: `${swing.get()}deg` }] }));
  const flight = useAnimatedStyle(() => ({ opacity: tag.get(), transform: [{ translateX: fly.x.get() }, { translateY: fly.y.get() }, { scale: fly.scale.get() }] }));
  const threadStyle = useAnimatedStyle(() => ({ opacity: thread.get() * tag.get() }));
  const id = useSvgId();
  if (gone) return null;
  const label = symbol < FOREIGN.length ? FOREIGN[symbol] : home;
  return <Animated.View ref={overlay} style={[StyleSheet.absoluteFill, stageStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={() => overlay.current?.measureInWindow((x, y) => { origin.current = { x, y }; })}>
    <StatusBar style="light" />
    <Pressable accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} onPress={() => finish(true)}>
      {decision === 'play' && <Animated.View style={[{ position: 'absolute', top: 0, left: width / 2 - TAG_W / 2, width: TAG_W, height: stringLength + TAG_H,
        transformOrigin: 'top' }, hanger]}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: TAG_W / 2 - 0.75, width: 1.5, height: stringLength + HOLE_Y,
          backgroundColor: 'rgba(255,255,255,0.45)' }, threadStyle]} />
        <Animated.View style={[{ position: 'absolute', top: stringLength, width: TAG_W, height: TAG_H }, flight]}>
          <Svg width={TAG_W} height={TAG_H} viewBox={`0 0 ${TAG_W} ${TAG_H}`}>
            <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={GOLD_TOP} /><Stop offset="1" stopColor={GOLD} /></LinearGradient></Defs>
            <Path fill={`url(#${id})`} fillRule="evenodd" d={`M64 2L124 40Q128 43 128 48L128 154Q128 168 114 168L14 168Q0 168 0 154L0 48Q0 43 4 40Z M55 ${HOLE_Y}a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z`} />
          </Svg>
          <View style={{ position: 'absolute', top: 58, left: 10, right: 10, height: 96, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.Text key={label} entering={reduced ? undefined : FadeInUp.duration(100).easing(curve)} adjustsFontSizeToFit numberOfLines={1}
              style={{ color: INK, fontFamily: fonts.semibold, fontSize: symbol < FOREIGN.length ? 60 : 40, lineHeight: 72, letterSpacing: -1 }}>{label}</Animated.Text>
          </View>
        </Animated.View>
      </Animated.View>}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 28, alignItems: 'center' }}>
        <Animated.Text style={{ color: 'rgba(255,255,255,0.6)', fontFamily: fonts.semibold, fontSize: 15, letterSpacing: 0.2 }}>Pouchy</Animated.Text>
      </View>
    </Pressable>
  </Animated.View>;
}
