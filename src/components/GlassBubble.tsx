import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, type LayoutRectangle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, { Easing, FadeIn, ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming,
  type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../ui';

/** A trigger's frame in window coordinates, from measureInWindow. */
export interface Origin { x: number; y: number; width: number; height: number; radius?: number }

// Liquid Glass jelly: width and height settle on different springs, so the surface wobbles once as it finds its shape.
// Travel is critically damped so the drop never overshoots its place, only its size.
export const JELLY = {
  travel: { duration: 340, dampingRatio: 0.9, reduceMotion: ReduceMotion.Never },
  width: { duration: 380, dampingRatio: 0.66, reduceMotion: ReduceMotion.Never },
  height: { duration: 320, dampingRatio: 0.74, reduceMotion: ReduceMotion.Never },
} as const;
// Dismissal reverses the entrance, faster and without the wobble.
const SETTLE = { duration: 220, dampingRatio: 1, reduceMotion: ReduceMotion.Never } as const;
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const quick = (duration: number) => ({ duration, easing: easeOut, reduceMotion: ReduceMotion.Never });

const RADIUS = 34;
const liquid = isLiquidGlassAvailable();
const AnimatedBlur = Animated.createAnimatedComponent(BlurView);
const AnimatedGlass = Animated.createAnimatedComponent(GlassView);

// Small inline bubbles (coach marks, hints) pop out of the point set by their transformOrigin with the same jelly.
export function bubbleIn(reduced: boolean, delay = 0) {
  if (reduced) return FadeIn.duration(200).delay(delay);
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ scaleX: 0.4 }, { scaleY: 0.3 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, quick(120))),
        transform: [{ scaleX: withDelay(delay, withSpring(1, JELLY.width)) }, { scaleY: withDelay(delay, withSpring(1, JELLY.height)) }],
      },
    };
  };
}

interface Frame { cx: SharedValue<number>; cy: SharedValue<number>; w: SharedValue<number>; h: SharedValue<number>; r: SharedValue<number> }

// A floating glass card over a blurred, dimmed screen. The glass lifts out of the trigger at `origin`, travels to the
// centre while stretching into the card's shape, jelly-settles, and its contents come into focus. Closing reverses it.
// Keep it mounted and toggle `open`; `onClosed` fires once the glass is back in its trigger.
export function GlassBubble({ open, origin, width, closeLabel, onRequestClose, onClosed, children }: {
  open: boolean; origin: Origin | null; width: number; closeLabel: string;
  onRequestClose: () => void; onClosed?: () => void; children: React.ReactNode;
}) {
  const { c, dark } = useTheme();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const [card, setCard] = useState<LayoutRectangle | null>(null);
  const placed = useRef(false);
  const f: Frame = { cx: useSharedValue(0), cy: useSharedValue(0), w: useSharedValue(0), h: useSharedValue(0), r: useSharedValue(RADIUS) };
  const glass = useSharedValue(0);
  const content = useSharedValue(0);
  const scrim = useSharedValue(0);
  const life = useSharedValue(0);

  useEffect(() => { if (open) setMounted(true); }, [open]);
  useEffect(() => {
    if (!mounted || !card) return;
    const target = { cx: card.x + card.width / 2, cy: card.y + card.height / 2, w: card.width, h: card.height, r: RADIUS };
    const source = origin ? { cx: origin.x + origin.width / 2, cy: origin.y + origin.height / 2, w: origin.width, h: origin.height, r: origin.radius ?? 22 }
      : { ...target, w: target.w * 0.88, h: target.h * 0.88 };
    const set = (to: typeof target) => { f.cx.set(to.cx); f.cy.set(to.cy); f.w.set(to.w); f.h.set(to.h); f.r.set(to.r); };
    if (open) {
      life.set(1);
      if (reduced) {
        set(target);
        [glass, content, scrim].forEach(v => v.set(withTiming(1, quick(200))));
      } else {
        if (!placed.current) { set(source); glass.set(origin ? 1 : 0); }
        f.cx.set(withSpring(target.cx, JELLY.travel));
        f.cy.set(withSpring(target.cy, JELLY.travel));
        f.w.set(withSpring(target.w, JELLY.width));
        f.h.set(withSpring(target.h, JELLY.height));
        f.r.set(withTiming(target.r, quick(220)));
        glass.set(withTiming(1, quick(120)));
        content.set(withDelay(110, withTiming(1, quick(200))));
        scrim.set(withTiming(1, quick(220)));
      }
      placed.current = true;
      return;
    }
    if (!placed.current) return;
    const done = () => { placed.current = false; setMounted(false); onClosed?.(); };
    if (reduced || !origin) {
      if (!reduced) { f.w.set(withSpring(source.w, SETTLE)); f.h.set(withSpring(source.h, SETTLE)); }
      [glass, content, scrim].forEach(v => v.set(withTiming(0, quick(150))));
      life.set(withTiming(0, quick(160), finished => { if (finished) scheduleOnRN(done); }));
      return;
    }
    content.set(withTiming(0, quick(90)));
    f.cx.set(withSpring(source.cx, SETTLE));
    f.cy.set(withSpring(source.cy, SETTLE));
    f.w.set(withSpring(source.w, SETTLE));
    f.h.set(withSpring(source.h, SETTLE));
    f.r.set(withTiming(source.r, quick(160)));
    scrim.set(withTiming(0, quick(200)));
    life.set(withTiming(0, quick(230), finished => { if (finished) scheduleOnRN(done); }));
  }, [open, mounted, card, origin, reduced]);

  const shell = useAnimatedStyle(() => ({
    position: 'absolute', left: f.cx.get() - f.w.get() / 2, top: f.cy.get() - f.h.get() / 2, width: Math.max(0, f.w.get()), height: Math.max(0, f.h.get()),
    borderRadius: Math.min(f.r.get(), f.h.get() / 2, f.w.get() / 2), opacity: glass.get(),
  }));
  const shadow = useAnimatedStyle(() => ({ opacity: scrim.get() }));
  const body = useAnimatedStyle(() => ({ opacity: content.get(), transform: [{ scale: reduced ? 1 : 0.96 + content.get() * 0.04 }] }));
  const backdrop = useAnimatedProps(() => ({ intensity: scrim.get() * 24 }));
  const dim = useAnimatedStyle(() => ({ opacity: scrim.get() }));
  const focus = useAnimatedProps(() => ({ intensity: reduced ? 0 : (1 - content.get()) * 28 }));

  return <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose} supportedOrientations={['portrait']}>
    <View style={StyleSheet.absoluteFill}>
      <AnimatedBlur animatedProps={backdrop} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.42)' : 'rgba(10,10,12,0.22)' }, dim]} />
      <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onRequestClose} style={StyleSheet.absoluteFill} />
      <Animated.View style={[shell, shadow, styles.shadow, { pointerEvents: 'none' }]} />
      {liquid ? <AnimatedGlass colorScheme={dark ? 'dark' : 'light'} style={[shell, { pointerEvents: 'none' }]} />
        : <AnimatedBlur intensity={100} tint={dark ? 'systemThickMaterialDark' : 'systemThickMaterialLight'}
          style={[shell, { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, pointerEvents: 'none' }]} />}
      <View style={styles.center}>
        <Animated.View accessibilityViewIsModal style={[styles.card, { width }, body]}
          onLayout={({ nativeEvent: { layout } }) => setCard(prev => prev && prev.x === layout.x && prev.y === layout.y
            && prev.width === layout.width && prev.height === layout.height ? prev : layout)}>
          {children}
          <AnimatedBlur animatedProps={focus} tint="default" style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} />
        </Animated.View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14, pointerEvents: 'box-none' },
  card: { borderRadius: RADIUS, borderCurve: 'continuous', overflow: 'hidden', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  shadow: { boxShadow: '0 22px 36px rgba(0,0,0,0.28)' },
});
