import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { currencyCodes, currencyNames, type Currency } from '../domain';
import { useModelContext } from '../model';
import { Field, Glass, Group, Icon, Press, Sheet, T, Title, haptic, useTheme } from '../ui';
import { Flag } from './Flag';

export function CurrencyPicker({ value, onChange, label, compact = false, inline = false, placeholder = false, hint }: {
  value: Currency; onChange: (code: Currency) => void; label: string; compact?: boolean;
  /** Bare flag, code and chevron for use inside another surface. */
  inline?: boolean;
  /** Inline only: nothing chosen yet, so show "Choose" instead of `value`. */
  placeholder?: boolean;
  /** Inline only: a first-run bubble under the trigger; tapping it opens the list. */
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const model = useModelContext();
  const { c, s } = useTheme();
  const favorite = (code: Currency) => model.preferences.favorites.includes(code);
  const visible = [...currencyCodes].sort((a, b) => Number(favorite(b)) - Number(favorite(a)))
    .filter(code => `${code} ${currencyNames[code]}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    {inline ? <View>
      <Press accessibilityRole="button" accessibilityLabel={placeholder ? `${label}: choose a currency` : `${label}: ${value}`} scale={0.95} hitSlop={8} onPress={() => { haptic('select'); setOpen(true); }}>
        <View style={[s.row, { justifyContent: 'flex-start', gap: 8, minHeight: 44 }]}>
          {placeholder ? <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.muted, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="globe" size={14} color={c.muted} fallback="?" />
          </View> : <Flag code={value} size={28} />}
          <T style={{ fontSize: 18, lineHeight: 22, fontWeight: '700', color: placeholder ? c.muted : c.ink }}>{placeholder ? 'Choose' : value}</T>
          <Icon name="chevron.down" size={11} color={c.muted} fallback={'\u25be'} />
        </View>
      </Press>
      {hint && <Hint text={hint} onPress={() => { haptic('select'); setOpen(true); }} />}
    </View> : <Press accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => { haptic('select'); setOpen(true); }} style={{ flex: 1 }}>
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

// First-run coach mark: drops out of the trigger it points at, once. Rare, so it can take a short entrance.
function Hint({ text, onPress }: { text: string; onPress: () => void }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  return <Animated.View style={{ position: 'absolute', top: '100%', left: -2, marginTop: 4, width: 230, zIndex: 10 }}
    entering={(reduced ? FadeIn.duration(200) : FadeInDown.duration(260).easing(Easing.bezier(0.23, 1, 0.32, 1)).withInitialValues({ opacity: 0, transform: [{ translateY: -6 }] })).delay(450)}
    exiting={FadeOut.duration(140)}>
    <Press scale={0.97} accessibilityRole="button" accessibilityLabel={text} onPress={onPress}>
      <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: c.ink, transform: [{ rotate: '45deg' }], marginLeft: 10, marginBottom: -6 }} />
      <View style={{ alignSelf: 'flex-start', backgroundColor: c.ink, borderRadius: 14, borderCurve: 'continuous', paddingHorizontal: 12, paddingVertical: 9, boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
        <T style={{ color: c.inverse, fontSize: 13, lineHeight: 18, fontWeight: '600' }}>{text}</T>
      </View>
    </Press>
  </Animated.View>;
}
