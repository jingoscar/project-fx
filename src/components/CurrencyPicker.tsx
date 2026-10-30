import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { currencyCodes, currencyNames, type Currency } from '../domain';
import { useModelContext } from '../model';
import { Field, Glass, Group, Icon, Press, Sheet, T, Title, haptic, useTheme } from '../ui';
import { Flag } from './Flag';

export function CurrencyPicker({ value, onChange, label, compact = false, inline = false }: {
  value: Currency; onChange: (code: Currency) => void; label: string; compact?: boolean;
  /** Bare flag, code and chevron for use inside another surface. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const model = useModelContext();
  const { c, s } = useTheme();
  const favorite = (code: Currency) => model.preferences.favorites.includes(code);
  const visible = [...currencyCodes].sort((a, b) => Number(favorite(b)) - Number(favorite(a)))
    .filter(code => `${code} ${currencyNames[code]}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    {inline ? <Press accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} scale={0.95} hitSlop={8} onPress={() => { haptic('select'); setOpen(true); }}>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 8, minHeight: 44 }]}>
        <Flag code={value} size={28} />
        <T style={{ fontSize: 18, lineHeight: 22, fontWeight: '700' }}>{value}</T>
        <Icon name="chevron.down" size={11} color={c.muted} fallback={'\u25be'} />
      </View>
    </Press> : <Press accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => { haptic('select'); setOpen(true); }} style={{ flex: 1 }}>
      <Glass interactive style={[s.row, { minHeight: 60, paddingHorizontal: 14, paddingVertical: 10 }]}>
        <Flag code={value} />
        <View style={{ flex: 1 }}>
          <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>{label}</T>
          <T style={[s.subtitle, { fontSize: 20, lineHeight: 24, fontWeight: '700' }]}>{value}</T>
          {!compact && <T numberOfLines={1} style={s.muted}>{currencyNames[value]}</T>}
        </View>
        <Icon name="chevron.up.chevron.down" size={14} color={c.muted} />
      </Glass>
    </Press>}
    <Sheet visible={open} onClose={() => setOpen(false)}>
      <View style={[s.page, { paddingTop: 0, paddingBottom: 12 }]}><Title>Currency.</Title><Field label="Search currencies" value={search} onChangeText={setSearch} autoFocus /></View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
        {!visible.length && <T style={s.muted}>No matching supported currency.</T>}
        {!!visible.length && <Group>{visible.map(code => <View key={code} style={[s.listRow, { paddingVertical: 4 }]}>
          <Pressable style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }} accessibilityRole="button" accessibilityLabel={`Select ${code}`}
            onPress={() => { haptic('select'); onChange(code); setOpen(false); setSearch(''); }}>
            <Flag code={code} />
            <View style={{ flex: 1 }}><T style={[s.subtitle, { fontWeight: '700' }]}>{code}</T><T style={s.muted}>{currencyNames[code]}</T></View>
            {code === value && <Icon name="checkmark" size={16} color={c.accent} fallback={'\u2713'} />}
          </Pressable>
          <Pressable hitSlop={8} style={{ padding: 10 }} accessibilityRole="button" accessibilityLabel={`Favorite ${code}`} accessibilityState={{ selected: favorite(code) }}
            onPress={() => { haptic('select'); void model.attempt(async () => {
              const favorites = favorite(code) ? model.preferences.favorites.filter(f => f !== code) : [...model.preferences.favorites, code];
              await model.updatePreferences({ favorites });
            }); }}>
            <Icon name={favorite(code) ? 'star.fill' : 'star'} size={18} color={favorite(code) ? '#FFB340' : c.muted} fallback={favorite(code) ? '\u2605' : '\u2606'} />
          </Pressable>
        </View>)}</Group>}
      </ScrollView>
    </Sheet>
  </>;
}
