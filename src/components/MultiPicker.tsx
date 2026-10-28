import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import type { Currency } from '../domain';
import type { CountryCode } from '../data/world';
import { Field, Glass, Icon, Sheet, T, Title, haptic, useTheme } from '../ui';
import { Flag } from './Flag';

export type PickerItem<C extends Currency | CountryCode> = { code: C; title: string; detail: string };

export function MultiPicker<C extends Currency | CountryCode>({ label, sheetTitle, searchLabel, items, selected, onChange, hint }: {
  label: string; sheetTitle: string; searchLabel: string; items: PickerItem<C>[]; selected: C[]; onChange: (next: C[]) => void; hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { c, s } = useTheme();
  const titles = new Map(items.map(item => [item.code, item.title]));
  const query = search.trim().toLowerCase();
  const visible = query ? items.filter(item => `${item.code} ${item.title} ${item.detail}`.toLowerCase().includes(query)) : items;
  const toggle = (code: C) => { haptic('select'); onChange(selected.includes(code) ? selected.filter(x => x !== code) : [...selected, code]); };
  const close = () => { setOpen(false); setSearch(''); };
  return <View style={{ gap: 8 }}>
    <T style={[s.muted, { paddingHorizontal: 4 }]}>{label}</T>
    <View style={s.wrap}>
      {selected.map(code => <Pressable key={code} accessibilityRole="button" accessibilityLabel={`Remove ${titles.get(code) ?? code}`} onPress={() => toggle(code)}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <Glass interactive style={[s.chip, { paddingLeft: 8 }]}>
          <Flag code={code} size={24} /><T style={s.chipText}>{titles.get(code) ?? code}</T><Icon name="xmark" size={11} color={c.muted} fallback={'\u00d7'} />
        </Glass>
      </Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel={sheetTitle} onPress={() => { haptic('select'); setOpen(true); }}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <View style={[s.chip, { borderWidth: 1, borderStyle: 'dashed', borderColor: c.accent }]}>
          <Icon name="plus" size={13} color={c.accent} fallback="+" /><T style={[s.chipText, { color: c.accent }]}>Add</T>
        </View>
      </Pressable>
    </View>
    {!!hint && <T style={[s.muted, { paddingHorizontal: 4 }]}>{hint}</T>}
    <Sheet visible={open} onClose={close}>
      <View style={[s.page, { paddingTop: 0, paddingBottom: 12 }]}><Title>{sheetTitle}</Title><Field label={searchLabel} value={search} onChangeText={setSearch} /></View>
      <FlatList data={visible} keyExtractor={item => item.code} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={14}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }} ItemSeparatorComponent={() => <View style={s.separator} />}
        ListEmptyComponent={<T style={s.muted}>No matches.</T>}
        renderItem={({ item }) => {
          const on = selected.includes(item.code);
          return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={item.title} onPress={() => toggle(item.code)}
            style={({ pressed }) => [s.listRow, { paddingHorizontal: 4 }, pressed && { backgroundColor: c.fill }]}>
            <Flag code={item.code} />
            <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>{item.title}</T><T style={s.muted}>{item.detail}</T></View>
            <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? c.accent : c.muted} fallback={on ? '\u2713' : '\u25cb'} />
          </Pressable>;
        }} />
    </Sheet>
  </View>;
}
