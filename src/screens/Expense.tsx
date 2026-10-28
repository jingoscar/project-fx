import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { categories, convert, dateSchema, expenseSchema, formatDay, localDate, outsideTrip, major, money, parseAmount, rateAge, rateSchema, separator, type Expense, type Trip } from '../domain';
import { useRate } from '../hooks';
import { useModelContext } from '../model';
import { inputMessage } from '../errors';
import { navigation, type Routes } from '../navigation';
import { Button, Card, Chip, Field, Hero, Icon, Label, Page, T, Title, Toggle, categorySymbols, useTheme } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { DateField } from '../components/DateField';

export function ExpenseScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'ExpenseEdit'>) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const original = model.records.find((r): r is Expense => r.kind === 'expense' && r.id === route.params.id);
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === (original?.tripId ?? model.preferences.activeTrip));
  const [id] = useState(original?.id ?? randomUUID());
  const [currency, setCurrency] = useState(original?.currency ?? route.params.currency ?? model.preferences.source);
  const [amount, setAmount] = useState(major(original?.amount ?? route.params.amount ?? '0', currency).replace('.', separator()));
  const [name, setName] = useState(original?.name ?? '');
  const [note, setNote] = useState(original?.note ?? '');
  const [date, setDate] = useState(original?.date ?? localDate());
  const [category, setCategory] = useState(original?.category ?? model.preferences.lastCategory);
  const [manual, setManual] = useState('');
  const [actual, setActual] = useState(original?.actual && original.homeAmount && trip ? major(original.homeAmount, trip.home).replace('.', separator()) : '');
  const [allowUnconverted, setAllowUnconverted] = useState(false);
  const [ackOld, setAckOld] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const saving = useRef(false);
  const validDate = dateSchema.safeParse(date);
  const home = trip?.home ?? model.preferences.home;
  const { rate: fetched, message } = useRate(currency, home, validDate.success && date !== localDate() ? date : undefined);
  let error = '';
  let rate = fetched;
  let minor = '0';
  let savedHome: string | null = null;
  let fee = original?.fee ?? model.preferences.fee;
  try {
    minor = parseAmount(amount, currency);
    const unchanged = original && original.amount === minor && original.currency === currency && !manual && original.homeAmount !== null;
    rate = unchanged ? original.rate : !original && date === localDate() && route.params.rate?.source === currency && route.params.rate.home === home ? route.params.rate : fetched;
    if (manual) rate = rateSchema.parse({ source: currency, home, value: manual.replace(separator(), '.'), provider: 'Manual', date, fetchedAt: new Date().toISOString() });
    if (currency === home) fee = '0';
    savedHome = unchanged && !(original.actual && !actual) ? original.homeAmount : rate || currency === home ? convert(minor, currency, home, rate, fee) : null;
    if (actual) savedHome = parseAmount(actual, home);
    if (minor === '0') error = 'Enter an amount greater than zero.';
    if (!validDate.success || date > localDate()) error = 'Use a valid expense date, no later than today.';
  } catch (e) { error = inputMessage(e, 'Check the amount, rate and date, then try again.'); }
  if (!trip) return <Page><Title>Choose a trip first.</Title><T>Your expense draft stays here while you create a trip.</T>
    <Button title="Create a trip" icon="plus" onPress={() => navigation.navigate('TripEdit', {})} />
    <T style={s.muted}>Or cancel and select an existing trip from Journal.</T></Page>;
  const stale = !!rate && rateAge(rate, date) > 7 && rate.provider !== 'Manual';
  return <Page><Title>{original ? 'Edit expense.' : 'Save expense.'}</Title>
    <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}><Icon name="suitcase.fill" size={13} color={c.muted} /><Label>{trip.name}</Label></View>
    <CurrencyPicker label="Purchase currency" value={currency} onChange={setCurrency} />
    <Field label="Original amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
    <Hero tone="blue" style={{ gap: 4 }}><T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{savedHome === null ? 'Unconverted' : money(savedHome, home)}</T>
      <T style={[s.small, s.white]}>{actual ? 'Known actual home charge' : `Saved estimate / ${fee}% fee`}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>{rate ? `${rate.provider}: ${rate.date} / ${rate.value}` : message}</T></Hero>
    <View style={s.wrap}>{categories.map(cat => <Chip key={cat} title={cat} icon={categorySymbols[cat]} selected={cat === category} onPress={() => setCategory(cat)} />)}</View>
    <Card>
      <Field label="Name or merchant (optional)" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
      <DateField label="Date" testID="expense-date" value={date} maximumDate={localDate()} onChange={setDate} />
      {validDate.success && outsideTrip(date, trip) && <T style={s.muted}>Outside {trip.name} ({formatDay(trip.start)} to {formatDay(trip.end)}). It will still count toward this trip.</T>}
    </Card>
    <Card>
      <Field label={`Manual rate: ${home} per 1 ${currency} (optional)`} value={manual} onChangeText={setManual} keyboardType="decimal-pad" />
      <Field label={`Known actual ${home} charge (optional)`} value={actual} onChangeText={setActual} keyboardType="decimal-pad" />
    </Card>
    {savedHome === null && <Card style={s.row}><T style={{ flex: 1 }}>Save without conversion. Exclude from home total until a rate is added.</T><Toggle accessibilityLabel="Save unconverted" value={allowUnconverted} onValueChange={setAllowUnconverted} /></Card>}
    {stale && <Card style={s.row}><T style={{ flex: 1 }}>This rate is over 7 days old. Use it for this expense?</T><Toggle accessibilityLabel="Acknowledge old rate" value={ackOld} onValueChange={setAckOld} /></Card>}
    {error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{error}</T> : null}
    <Button title={original ? 'Save changes' : 'Confirm expense'} icon="checkmark" loading={model.busy}
      disabled={!!error || savedHome === null && !allowUnconverted || stale && !ackOld}
      onPress={() => {
        if (saving.current) return;
        saving.current = true;
        void model.attempt(async () => {
          try {
            const expense = expenseSchema.parse({ kind: 'expense', id, revision: original?.revision ?? 0, deleted: false,
              tripId: trip.id, amount: minor, currency, homeAmount: savedHome, rate, fee, actual: !!actual, category, name: name.trim(), note, date,
              occurredAt: original?.occurredAt ?? new Date().toISOString(), timezone: original?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone });
            await model.save(expense); await model.updatePreferences({ lastCategory: category });
            nav.goBack();
            if (!original) navigation.navigate('Main', { screen: 'Convert', params: { reset: Date.now() } });
            await model.syncNow();
          } finally { saving.current = false; }
        });
      }} />
    {original && <Button secondary destructive icon="trash" title="Delete expense" onPress={() => setDeleting(true)} />}
    {deleting && original && <Card><T>Delete this recorded expense? Totals will update.</T><Button destructive title="Confirm deletion" loading={model.busy} onPress={() => void model.attempt(async () => {
      await model.save({ ...original, deleted: true }); nav.goBack(); await model.syncNow();
    })} /><Button secondary title="Keep expense" onPress={() => setDeleting(false)} /></Card>}
    {model.error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{model.error.message}</T> : null}
  </Page>;
}
