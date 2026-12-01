import React, { useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { formatDay, formatRange, spanDays, type DateRange } from '../domain';
import { Glass, Icon, Press, T, haptic, useTheme } from '../ui';
import { FloatingDatePicker, FloatingRangePicker } from './FloatingDatePicker';
import type { Origin } from './GlassBubble';

export interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  testID?: string;
}
export interface DateRangeFieldProps extends Omit<DateFieldProps, 'value' | 'onChange'> {
  value: DateRange;
  onChange: (value: DateRange) => void;
}

// The tile's glass lifts out into the calendar, so the tile hides until the glass has settled back into it.
function useLift() {
  const ref = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const show = () => {
    haptic('select');
    Keyboard.dismiss();
    const reveal = (frame: Origin | null) => { setOrigin(frame); setLifted(true); setOpen(true); };
    if (!ref.current) return reveal(null);
    ref.current.measureInWindow((x, y, width, height) => reveal(width && height ? { x, y, width, height, radius: 22 } : null));
  };
  return { ref, open, lifted, origin, show, close: () => setOpen(false), settled: () => setLifted(false) };
}

function Tile({ lift, label, value, detail, testID }: { lift: ReturnType<typeof useLift>; label: string; value: string; detail?: string; testID?: string }) {
  const { c, s } = useTheme();
  return <View ref={lift.ref} collapsable={false} style={{ opacity: lift.lifted ? 0 : 1 }}>
    <Press testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${value}${detail ? `, ${detail}` : ''}`} accessibilityHint="Opens a calendar"
      onPress={lift.show}>
      <Glass interactive style={[s.row, { minHeight: 56, paddingHorizontal: 14, paddingVertical: 8 }]}>
        <View style={{ flex: 1 }}>
          <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>{label}</T>
          <T numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.subtitle, { fontSize: 17, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{value}</T>
        </View>
        {!!detail && <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{detail}</T>}
        <Icon name="calendar" size={16} color={c.muted} />
      </Glass>
    </Press>
  </View>;
}

// A glass date tile that opens the floating calendar.
export function DateField({ label, value, onChange, minimumDate, maximumDate, testID }: DateFieldProps) {
  const lift = useLift();
  return <>
    <Tile lift={lift} label={label} value={formatDay(value)} testID={testID} />
    <FloatingDatePicker visible={lift.open} origin={lift.origin} title={label} value={value} onChange={onChange} onClose={lift.close} onClosed={lift.settled}
      minimumDate={minimumDate} maximumDate={maximumDate} />
  </>;
}

// A start and end date in one tile and one calendar.
export function DateRangeField({ label, value, onChange, minimumDate, maximumDate, testID }: DateRangeFieldProps) {
  const lift = useLift();
  const days = spanDays(value.start, value.end);
  return <>
    <Tile lift={lift} label={label} value={formatRange(value.start, value.end)} detail={`${days} ${days === 1 ? 'day' : 'days'}`} testID={testID} />
    <FloatingRangePicker visible={lift.open} origin={lift.origin} title={label} value={value} onChange={onChange} onClose={lift.close} onClosed={lift.settled}
      minimumDate={minimumDate} maximumDate={maximumDate} />
  </>;
}
