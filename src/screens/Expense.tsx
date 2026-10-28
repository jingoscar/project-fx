import React, { useRef, useState } from 'react';
import { Switch, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { categories, convert, dateSchema, expenseSchema, localDate, major, money, parseAmount, rateAge, rateSchema, separator, type Expense, type Trip } from '../domain';
import { useRate } from '../hooks';
import { useModelContext } from '../model';
import { navigation, type Routes } from '../navigation';
import { Button, Card, Chip, Field, Label, Page, T, Title, s } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';

export function ExpenseScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'ExpenseEdit'>) {
  const model = useModelContext();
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
  } catch (e) { error = e instanceof Error ? e.message : 'Invalid expense.'; }
  if (!trip) return <Page><Title>Choose a trip first.</Title><T>Your expense draft stays here while you create a trip.</T>
    <Button title="Create a trip" onPress={() => navigation.navigate('TripEdit', {})} />
    <T style={s.muted}>Or cancel and select an existing trip from Journal.</T></Page>;
  const stale = !!rate && rateAge(rate, date) > 7 && rate.provider !== 'Manual';
  return <Page><Title>{original ? 'Edit expense.' : 'Save expense.'}</Title><Label>{trip.name}</Label>
    <CurrencyPicker label="Purchase currency" value={currency} onChange={setCurrency} />
    <Field label="Original amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
    <Card style={s.dark}><T style={[s.amount, s.white]}>{savedHome === null ? 'Unconverted' : money(savedHome, home)}</T>
      <T style={[s.small, s.white]}>{actual ? 'Known actual home charge' : `Saved estimate / ${fee}% fee`}</T>
      <T style={[s.small, s.white]}>{rate ? `${rate.provider}: ${rate.date} / ${rate.value}` : message}</T></Card>
    <View style={s.wrap}>{categories.map(c => <Chip key={c} title={c} selected={c === category} onPress={() => setCategory(c)} />)}</View>
    <Field label="Name or merchant (optional)" value={name} onChangeText={setName} maxLength={80} />
    <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
    <Field label="Expense date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
    <Field label={`Manual rate: ${home} per 1 ${currency} (optional)`} value={manual} onChangeText={setManual} keyboardType="decimal-pad" />
    <Field label={`Known actual ${home} charge (optional)`} value={actual} onChangeText={setActual} keyboardType="decimal-pad" />
    {savedHome === null && <View style={s.row}><T style={{ flex: 1 }}>Save without conversion. Exclude from home total until a rate is added.</T><Switch accessibilityLabel="Save unconverted" value={allowUnconverted} onValueChange={setAllowUnconverted} /></View>}
    {stale && <View style={s.row}><T style={{ flex: 1 }}>This rate is over 7 days old. Use it for this expense?</T><Switch accessibilityLabel="Acknowledge old rate" value={ackOld} onValueChange={setAckOld} /></View>}
    {error ? <T accessibilityRole="alert">{error}</T> : null}
    <Button title={original ? 'Save changes' : 'Confirm expense'} loading={model.busy}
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
    {original && <Button secondary title="Delete expense" onPress={() => setDeleting(true)} />}
    {deleting && original && <Card><T>Delete this recorded expense? Totals will update.</T><Button title="Confirm deletion" loading={model.busy} onPress={() => void model.attempt(async () => {
      await model.save({ ...original, deleted: true }); nav.goBack(); await model.syncNow();
    })} /><Button secondary title="Keep expense" onPress={() => setDeleting(false)} /></Card>}
    {model.error ? <T accessibilityRole="alert">{model.error}</T> : null}
  </Page>;
}
