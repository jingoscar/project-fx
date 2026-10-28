import React from 'react';
import { View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { clampDate, dateFromISO, localDate } from '../domain';
import { T, haptic, useTheme } from '../ui';

export interface DateFieldProps {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  testID?: string;
}
// Native iOS compact date picker: a tappable pill that opens Apple's calendar popover.
export function DateField({ label, value, onChange, minimumDate, maximumDate, testID }: DateFieldProps) {
  const { c, s, dark } = useTheme();
  return <View style={[s.row, { minHeight: 50 }]}>
    <T style={[s.muted, { flex: 1, paddingHorizontal: 4 }]}>{label}</T>
    <DateTimePicker testID={testID} accessibilityLabel={label} value={dateFromISO(value)} mode="date" display="compact"
      minimumDate={minimumDate ? dateFromISO(minimumDate) : undefined} maximumDate={maximumDate ? dateFromISO(maximumDate) : undefined}
      accentColor={c.accent} themeVariant={dark ? 'dark' : 'light'}
      onValueChange={(_event, date) => { haptic('select'); onChange(clampDate(localDate(date), minimumDate, maximumDate)); }} />
  </View>;
}
