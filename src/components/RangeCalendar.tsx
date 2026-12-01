import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { dateFromISO, firstWeekday, localDate, monthGrid, shiftMonth } from '../domain';
import { alpha } from '../tint';
import { EASE_OUT, Icon, T, haptic, useTheme } from '../ui';

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const fade = { transitionProperty: 'opacity', transitionDuration: 120, transitionTimingFunction: EASE_OUT } as const;
const CELL = 44;
const MARK = 38;

export interface RangeCalendarProps {
  start: string;
  /** null while waiting for the end day. */
  end: string | null;
  onPick: (day: string) => void;
  minimumDate?: string;
  maximumDate?: string;
}

// One month at a time, like the system inline calendar, with a range band. Arrows and horizontal swipes change month.
export function RangeCalendar({ start, end, onPick, minimumDate, maximumDate }: RangeCalendarProps) {
  const { c, s } = useTheme();
  const reduced = useReducedMotion();
  const [month, setMonth] = useState(start.slice(0, 7));
  const [direction, setDirection] = useState(0);
  const weekStart = useMemo(() => firstWeekday(), []);
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2026, 10, 1 + (weekStart + i) % 7)).toUpperCase()), [weekStart]);
  const today = localDate();
  const canBack = !minimumDate || shiftMonth(month, -1) >= minimumDate.slice(0, 7);
  const canForward = !maximumDate || shiftMonth(month, 1) <= maximumDate.slice(0, 7);
  const go = (delta: number) => {
    if (delta < 0 ? !canBack : !canForward) return;
    haptic('select');
    setDirection(delta);
    setMonth(m => shiftMonth(m, delta));
  };
  const swipe = Gesture.Pan().activeOffsetX([-16, 16]).failOffsetY([-12, 12]).onEnd(e => {
    if (e.translationX < -40 || e.velocityX < -500) scheduleOnRN(go, 1);
    else if (e.translationX > 40 || e.velocityX > 500) scheduleOnRN(go, -1);
  });
  const title = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(dateFromISO(`${month}-01`));
  const enter = reduced || !direction ? FadeIn.duration(150)
    : (direction > 0 ? FadeInRight : FadeInLeft).duration(200).easing(easeOut).withInitialValues({ transform: [{ translateX: direction * 14 }] });
  const cells = monthGrid(month, weekStart);
  return <GestureHandlerRootView style={{ gap: 4 }}>
    <View style={[s.row, { paddingLeft: 4 }]}>
      <T accessibilityRole="header" accessibilityLiveRegion="polite" style={[s.subtitle, { flex: 1 }]}>{title}</T>
      {[{ delta: -1, icon: 'chevron.left', label: 'Previous month', on: canBack }, { delta: 1, icon: 'chevron.right', label: 'Next month', on: canForward }].map(arrow =>
        <Pressable key={arrow.delta} accessibilityRole="button" accessibilityLabel={arrow.label} disabled={!arrow.on} aria-disabled={!arrow.on} onPress={() => go(arrow.delta)}
          style={({ pressed }) => [styles.arrow, { opacity: !arrow.on ? 0.3 : pressed ? 0.5 : 1 }]}>
          <Icon name={arrow.icon as 'chevron.left'} size={17} color={c.accent} fallback={arrow.delta < 0 ? '\u2039' : '\u203a'} />
        </Pressable>)}
    </View>
    <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {weekdays.map(day => <T key={day} style={[s.muted, styles.weekday]}>{day}</T>)}
    </View>
    <GestureDetector gesture={swipe}>
      <Animated.View key={month} entering={enter} style={styles.grid}>
        {cells.map((day, i) => day ? <Day key={day} day={day} start={start} end={end} today={day === today}
          roundLeft={i % 7 === 0 || !cells[i - 1]} roundRight={i % 7 === 6 || !cells[i + 1]}
          disabled={(!!minimumDate && day < minimumDate) || (!!maximumDate && day > maximumDate) || (end === null && day < start)}
          onPress={() => { haptic('select'); onPick(day); }} /> : <View key={`blank${i}`} style={styles.cell} />)}
      </Animated.View>
    </GestureDetector>
  </GestureHandlerRootView>;
}

function Day({ day, roundLeft, roundRight, start, end, today, disabled, onPress }: {
  day: string; roundLeft: boolean; roundRight: boolean; start: string; end: string | null; today: boolean; disabled: boolean; onPress: () => void;
}) {
  const { c, s } = useTheme();
  const band = alpha(c.accent, 0.16);
  const spans = end !== null && start < end;
  const edge = day === start || day === end;
  const marked = edge && (end !== null || day === start);
  const inside = spans && day > start && day < end!;
  const left = spans && (inside || day === end);
  const right = spans && (inside || day === start);
  const label = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dateFromISO(day));
  const role = end === null && day === start ? ', start, choose an end date' : day === start && day === end ? ', start and end'
    : day === start ? ', start' : day === end ? ', end' : inside ? ', in range' : '';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}${role}`} accessibilityState={{ selected: marked || inside, disabled }}
    disabled={disabled} onPress={onPress} style={styles.cell}>
    {({ pressed }) => <>
      <Animated.View style={[styles.half, { left: 0, backgroundColor: band, opacity: left ? 1 : 0 }, roundLeft && styles.roundLeft, fade]} />
      <Animated.View style={[styles.half, { right: 0, backgroundColor: band, opacity: right ? 1 : 0 }, roundRight && styles.roundRight, fade]} />
      <Animated.View style={[styles.mark, { backgroundColor: c.accent, opacity: marked ? 1 : 0 }, fade]} />
      {pressed && !marked && <View style={[styles.mark, { backgroundColor: c.fill }]} />}
      <T style={[styles.number, { fontVariant: ['tabular-nums'] }, marked ? { color: '#fff', fontWeight: '700' } : today ? { color: c.accent, fontWeight: '700' } : null,
        disabled && { color: c.muted, opacity: 0.45 }]}>{Number(day.slice(8))}</T>
    </>}
  </Pressable>;
}

const styles = StyleSheet.create({
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 8 },
  cell: { width: `${100 / 7}%`, height: CELL, alignItems: 'center', justifyContent: 'center' },
  half: { position: 'absolute', top: (CELL - MARK) / 2, height: MARK, width: '50%' },
  roundLeft: { borderTopLeftRadius: MARK / 2, borderBottomLeftRadius: MARK / 2 },
  roundRight: { borderTopRightRadius: MARK / 2, borderBottomRightRadius: MARK / 2 },
  mark: { position: 'absolute', width: MARK, height: MARK, borderRadius: MARK / 2 },
  number: { fontSize: 17, lineHeight: 22, textAlign: 'center' },
});
