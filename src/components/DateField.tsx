import React, { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { formatDay } from '../domain';
import { Glass, Icon, Press, T, haptic, useTheme } from '../ui';
import { FloatingDatePicker } from './FloatingDatePicker';

export interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  testID?: string;
}
// A glass date tile that opens the floating frosted calendar.
export function DateField({ label, value, onChange, minimumDate, maximumDate, testID }: DateFieldProps) {
  const { c, s } = useTheme();
  const [open, setOpen] = useState(false);
  return <>
    <Press testID={testID} accessibilityRole="button" accessibilityLabel={`${label}: ${formatDay(value)}`} accessibilityHint="Opens a calendar"
      onPress={() => { haptic('select'); Keyboard.dismiss(); setOpen(true); }}>
      <Glass interactive style={[s.row, { minHeight: 56, paddingHorizontal: 14, paddingVertical: 8 }]}>
        <View style={{ flex: 1 }}>
          <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>{label}</T>
          <T numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.subtitle, { fontSize: 17, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{formatDay(value)}</T>
        </View>
        <Icon name="calendar" size={16} color={c.muted} />
      </Glass>
    </Press>
    <FloatingDatePicker visible={open} title={label} value={value} onChange={onChange} onClose={() => setOpen(false)}
      minimumDate={minimumDate} maximumDate={maximumDate} />
  </>;
}
