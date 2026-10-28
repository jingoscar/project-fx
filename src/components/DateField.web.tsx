import React from 'react';
import { View } from 'react-native';
import { clampDate, dateSchema } from '../domain';
import { T, useTheme } from '../ui';
import type { DateFieldProps } from './DateField';

// Browser preview: the platform's native date input, styled to match the frosted fields.
export function DateField({ label, value, onChange, minimumDate, maximumDate, testID }: DateFieldProps) {
  const { c, s, dark } = useTheme();
  return <View style={[s.row, { minHeight: 50 }]}>
    <T style={[s.muted, { flex: 1, paddingHorizontal: 4 }]}>{label}</T>
    <input type="date" aria-label={label} data-testid={testID} value={value} min={minimumDate} max={maximumDate} required
      onChange={event => { const next = event.currentTarget.value; if (dateSchema.safeParse(next).success) onChange(clampDate(next, minimumDate, maximumDate)); }}
      style={{ fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', fontSize: 16, outlineColor: c.accent, fontWeight: 600, color: c.ink, background: c.fill, border: 'none', borderRadius: 12,
        padding: '8px 12px', minHeight: 36, colorScheme: dark ? 'dark' : 'light', accentColor: c.accent, fontVariantNumeric: 'tabular-nums' }} />
  </View>;
}
export type { DateFieldProps } from './DateField';
