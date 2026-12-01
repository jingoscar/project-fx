import React from 'react';
import { View } from 'react-native';
import { money, type Expense, type Trip } from '../domain';
import { navigation } from '../navigation';
import { alpha } from '../tint';
import { Badge, Press, T, categoryColors, categorySymbols, haptic, useTheme } from '../ui';
import { Flag } from './Flag';

export function ExpenseRow({ expense: e, home, duplicate }: { expense: Expense; home: Trip['home']; duplicate: boolean }) {
  const { c, s } = useTheme();
  return <Press scale={0.98} accessibilityRole="button" accessibilityLabel={`Edit ${e.name || e.category}${e.review ? ', needs a check' : ''}${duplicate ? ', possible duplicate' : ''}`}
    onPress={() => { haptic('select'); navigation.navigate('ExpenseEdit', { id: e.id }); }}>
    <View style={s.listRow}>
      <Badge icon={categorySymbols[e.category]} color={categoryColors[e.category]} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={s.row}><T numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>{e.name || e.category}</T>
          {e.review && <View style={[s.pill, { minHeight: 20, paddingHorizontal: 8, backgroundColor: alpha(c.accent, 0.14) }]}>
            <T style={[s.small, { color: c.accent, fontWeight: '600' }]}>Auto</T></View>}
          <T style={[{ fontWeight: '600', fontVariant: ['tabular-nums'] }, e.homeAmount === null && { color: c.danger }]}>{e.homeAmount === null ? 'Unconverted' : money(e.homeAmount, home)}</T></View>
        <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}><Flag code={e.currency} size={16} />
          <T numberOfLines={1} style={[s.muted, { flex: 1 }, duplicate && { color: c.warning }]}>{duplicate ? 'Possible duplicate' : `${money(e.amount, e.currency)} / ${e.actual ? 'Actual charge' : 'Saved estimate'}`}</T></View>
      </View>
    </View>
  </Press>;
}
