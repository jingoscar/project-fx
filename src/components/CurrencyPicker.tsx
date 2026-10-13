import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { currencyCodes, currencyNames, type Currency } from '../domain';
import { useModelContext } from '../model';
import { Button, Field, T, Title, s } from '../ui';

export function CurrencyPicker({ value, onChange, label, compact = false }: { value: Currency; onChange: (code: Currency) => void; label: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const model = useModelContext();
  const visible = [...currencyCodes].sort((a, b) => Number(model.preferences.favorites.includes(b)) - Number(model.preferences.favorites.includes(a)))
    .filter(code => `${code} ${currencyNames[code]}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(true)} style={[s.card, { flex: 1, padding: compact ? 8 : 12, minHeight: 44 }]}>
      {!compact && <T style={s.muted}>{label}</T>}<T style={s.subtitle}>{value}</T>
    </Pressable>
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={s.page}><Title>Currency.</Title><Field label="Search currencies" value={search} onChangeText={setSearch} autoFocus /><Button secondary title="Done" onPress={() => setOpen(false)} /></View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 22 }}>
          {!visible.length && <T>No matching supported currency.</T>}
          {visible.map(code => <View key={code} style={[s.row, s.entry]}>
            <Pressable style={{ flex: 1, minHeight: 44 }} accessibilityRole="button" accessibilityLabel={`Select ${code}`} onPress={() => { onChange(code); setOpen(false); setSearch(''); }}>
              <T style={s.subtitle}>{code}</T><T style={s.muted}>{currencyNames[code]}</T>
            </Pressable>
            <Pressable style={{ padding: 14 }} accessibilityRole="button" accessibilityLabel={`Favorite ${code}`} onPress={() => void model.attempt(async () => {
              const favorites = model.preferences.favorites.includes(code) ? model.preferences.favorites.filter(c => c !== code) : [...model.preferences.favorites, code];
              await model.updatePreferences({ favorites });
            })}><T>{model.preferences.favorites.includes(code) ? '\u2605' : '\u2606'}</T></Pressable>
          </View>)}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}
