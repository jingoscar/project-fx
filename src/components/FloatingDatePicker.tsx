import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { clampDate, dateFromISO, formatDay, formatRange, localDate, pickRange, spanDays, type DateRange } from '../domain';
import { Label, T, haptic, useTheme } from '../ui';
import { GlassBubble, type Origin } from './GlassBubble';
import { RangeCalendar } from './RangeCalendar';

interface PopupProps {
  visible: boolean;
  title: string;
  /** Where the glass lifts from: the tapped field. */
  origin: Origin | null;
  onClose: () => void;
  /** Fires once the glass has settled back into the field. */
  onClosed?: () => void;
  minimumDate?: string;
  maximumDate?: string;
}
export interface FloatingDatePickerProps extends PopupProps {
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
}
export interface FloatingRangePickerProps extends PopupProps {
  value: DateRange;
  onChange: (value: DateRange) => void;
}

// The shared calendar card: title, the chosen value large, and Done.
function DatePopup({ visible, title, origin, onClose, onClosed, value, detail, done = true, children }: Omit<PopupProps, 'minimumDate' | 'maximumDate'> & {
  value: string; detail?: string; done?: boolean; children: React.ReactNode;
}) {
  const { c, s } = useTheme();
  const { width } = useWindowDimensions();
  const close = () => { haptic('select'); onClose(); };
  return <GlassBubble open={visible} origin={origin} width={Math.min(width - 28, 400)} closeLabel="Close calendar" onRequestClose={onClose} onClosed={onClosed}>
    <View style={{ gap: 4 }}>
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Label>{title}</Label>
          <T accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
            style={[s.title, { fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] }]}>{value}</T>
          {!!detail && <T accessibilityLiveRegion="polite" style={s.muted}>{detail}</T>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" accessibilityState={{ disabled: !done }} disabled={!done} hitSlop={10} onPress={close}
          style={({ pressed }) => [styles.done, { backgroundColor: c.ink, opacity: done ? 1 : 0.3, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <T style={{ color: c.inverse, fontWeight: '700', fontSize: 15 }}>Done</T>
        </Pressable>
      </View>
      <View style={[styles.rule, { backgroundColor: c.line }]} />
      {children}
    </View>
  </GlassBubble>;
}

// One date: wraps the native inline UIDatePicker and saves every change as it happens.
export function FloatingDatePicker({ value, onChange, minimumDate, maximumDate, ...popup }: FloatingDatePickerProps) {
  const { c, dark } = useTheme();
  const pick = (date: Date) => {
    const next = clampDate(localDate(date), minimumDate, maximumDate);
    if (next !== value) { haptic('select'); onChange(next); }
  };
  return <DatePopup {...popup} value={formatDay(value)}>
    {/* Explicit size: the library's own measurement of the inline style can be zero, which hides the calendar. */}
    <DateTimePicker style={{ alignSelf: 'stretch', height: 372 }} value={dateFromISO(value)} mode="date" display="inline"
      minimumDate={minimumDate ? dateFromISO(minimumDate) : undefined} maximumDate={maximumDate ? dateFromISO(maximumDate) : undefined}
      accentColor={c.accent} themeVariant={dark ? 'dark' : 'light'} onValueChange={(_event, date) => pick(date)} />
  </DatePopup>;
}

// A start and an end in one calendar: tap the start, then the end. A finished range saves straight away;
// closing halfway keeps the previous dates.
export function FloatingRangePicker({ value, onChange, minimumDate, maximumDate, ...popup }: FloatingRangePickerProps) {
  const [draft, setDraft] = useState<{ start: string; end: string | null }>(value);
  useEffect(() => { if (popup.visible) setDraft(value); }, [popup.visible]);
  const waiting = draft.end === null;
  const pick = (day: string) => {
    const next = pickRange(draft, day);
    setDraft(next);
    if (next.end !== null) onChange({ start: next.start, end: next.end });
  };
  const days = draft.end === null ? 0 : spanDays(draft.start, draft.end);
  return <DatePopup {...popup} done={!waiting}
    value={waiting ? `${formatDay(draft.start)} \u2013` : formatRange(draft.start, draft.end!)}
    detail={waiting ? 'Now choose the end date' : `${days} ${days === 1 ? 'day' : 'days'}`}>
    <RangeCalendar start={draft.start} end={draft.end} onPick={pick} minimumDate={minimumDate} maximumDate={maximumDate} />
  </DatePopup>;
}

const styles = StyleSheet.create({
  done: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rule: { height: StyleSheet.hairlineWidth, marginTop: 10, marginHorizontal: -16 },
});
