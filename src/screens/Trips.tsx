import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import Decimal from 'decimal.js';
import { adjustTripRange, categories, formatDay, localDate, major, outsideTrip, money, parseAmount, separator, total, tripSchema, type Expense, type Trip } from '../domain';
import { useModelContext } from '../model';
import { navigation, type Routes } from '../navigation';
import { Badge, Button, Card, Field, Glass, Group, Hero, Icon, Label, Orbit, Page, T, Title, categorySymbols, haptic, useTheme } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { Flag } from '../components/Flag';
import { DateField } from '../components/DateField';

export function TripScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === model.preferences.activeTrip);
  const [filter, setFilter] = useState('');
  const [confirmFinish, setConfirmFinish] = useState(false);
  if (!trip) return <Page><Title>Your next trip.</Title>
    <Hero><Orbit height={150} /><T style={[s.title, s.white, { fontSize: 28, lineHeight: 34 }]}>Go further.{'\n'}Know the cost.</T></Hero>
    <T style={s.muted}>Create a trip to keep every purchase together. You can use as many currencies as your itinerary needs.</T>
    <Button title="Create a trip" icon="plus" onPress={() => navigation.navigate('TripEdit', {})} />
    <Button secondary title="Choose from journal" icon="book" onPress={() => navigation.navigate('Main', { screen: 'Journal' })} /></Page>;
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === trip.id);
  const spent = total(expenses);
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const balance = trip.budget ? new Decimal(trip.budget).sub(spent) : null;
  const progress = trip.budget === '0' ? 100 : trip.budget ? Math.min(100, new Decimal(spent).div(trip.budget).mul(100).toNumber()) : 0;
  const shown = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt))
    .filter(e => `${e.name} ${e.category} ${e.currency}`.toLowerCase().includes(filter.toLowerCase()));
  return <Page><View style={s.row}><Title>Your trip.</Title>
    <Pressable accessibilityRole="button" accessibilityLabel="Edit trip" hitSlop={8} onPress={() => { haptic('select'); navigation.navigate('TripEdit', { id: trip.id }); }}>
      <Glass interactive style={s.pill}><Icon name="pencil" size={13} color={c.accent} /><T style={[s.chipText, { color: c.accent }]}>Edit trip</T></Glass>
    </Pressable></View>
    <Hero><Label light>{`${formatDay(trip.start)} \u2013 ${formatDay(trip.end)}`}</Label><T style={[s.title, s.white]}>{trip.name}</T><Orbit />
      <View style={[s.pill, { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.22)' }]}>
        <Icon name={trip.completed ? 'checkmark.seal.fill' : 'airplane'} size={13} color="#fff" />
        <T style={[s.small, s.white, { fontWeight: '600' }]}>{trip.completed ? 'Completed' : 'Active'} / Home: {trip.home}</T>
        <Flag code={trip.home} size={16} />
      </View></Hero>
    <Card><Label>Recorded trip spend</Label><T adjustsFontSizeToFit numberOfLines={1} style={s.amount}>{money(spent, trip.home)}</T>
      {balance && <><T style={s.muted}>Budget: {money(trip.budget!, trip.home)}</T>
        <View style={[s.clip, { height: 10, borderRadius: 5, backgroundColor: c.fill }]}>
          <View style={{ height: 10, borderRadius: 5, width: `${progress}%`, backgroundColor: balance.gte(0) ? c.ink : c.danger }} />
        </View>
        <T style={[s.muted, balance.lt(0) && { color: c.danger }]}>{money(balance.abs().toFixed(0), trip.home)} {balance.gte(0) ? 'remaining' : 'over budget'}</T></>}
      {!!missing && <T accessibilityRole="alert" style={[s.muted, { color: c.danger }]}>{missing} unconverted expense(s) excluded from this total. Open them to add a rate.</T>}
    </Card>
    <Button title="Add expense" icon="plus" onPress={() => navigation.navigate('Main', { screen: 'Convert' })} />
    {spent !== '0' && <><Label>By category</Label>
    <Group>{categories.map(category => {
      const categoryTotal = total(expenses.filter(e => e.category === category));
      return categoryTotal !== '0' ? <View style={s.listRow} key={category}><Badge icon={categorySymbols[category]} /><T style={{ flex: 1 }}>{category}</T>
        <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{money(categoryTotal, trip.home)}</T></View> : null;
    })}</Group></>}
    <Field label="Find an expense" value={filter} onChangeText={setFilter} placeholder="Name, category or currency" />
    {!expenses.length && <T style={s.muted}>No purchases logged. Converting a price never adds one automatically.</T>}
    {!!shown.length && <Group>{shown.map(e =>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${e.name || e.category}`} key={e.id} style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}
        onPress={() => { haptic('select'); navigation.navigate('ExpenseEdit', { id: e.id }); }}>
        <Badge icon={categorySymbols[e.category]} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={s.row}><T numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>{e.name || e.category}</T>
            <T style={[{ fontWeight: '600', fontVariant: ['tabular-nums'] }, e.homeAmount === null && { color: c.danger }]}>{e.homeAmount === null ? 'Unconverted' : money(e.homeAmount, trip.home)}</T></View>
          <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}><Flag code={e.currency} size={16} />
            <T style={[s.muted, { flex: 1 }]}>{formatDay(e.date)} / {money(e.amount, e.currency)} / {e.actual ? 'Actual charge' : 'Saved estimate'}</T></View>
        </View>
      </Pressable>)}</Group>}
    <Button secondary title="Your trip story" icon="sparkles" onPress={() => {
      if (model.pro) navigation.navigate('Story', { tripId: trip.id });
      else navigation.navigate('Pro');
    }} />
    <Button secondary title={trip.completed ? 'Reopen trip' : 'Finish trip'} icon={trip.completed ? 'arrow.uturn.backward' : 'flag.checkered'} onPress={() => setConfirmFinish(true)} />
    {confirmFinish && <Card><T>{trip.completed ? 'Reopen this trip for more expenses?' : `Finish this trip with end date ${formatDay(trip.end)}? Edit the trip first if this date is incorrect. Your records remain editable and free to read.`}</T><Button title="Confirm" onPress={() => void model.attempt(async () => {
      await model.save({ ...trip, completed: !trip.completed }); setConfirmFinish(false); await model.syncNow();
    })} /><Button secondary title="Cancel" onPress={() => setConfirmFinish(false)} /></Card>}
  </Page>;
}
export function JournalScreen() {
  const model = useModelContext();
  const { s } = useTheme();
  const trips = model.records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted);
  return <Page><Title>Journal.</Title><Label>Everywhere you have been</Label>
    {!trips.length && <T style={s.muted}>Your trips will live here. All your records remain readable for free.</T>}
    {trips.map(trip => <Pressable key={trip.id} accessibilityRole="button" style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}
      onPress={() => { haptic('select'); void model.attempt(async () => {
        await model.updatePreferences({ activeTrip: trip.id, source: trip.source }); navigation.navigate('Main', { screen: 'Trip' });
      }); }}>
      <Hero><View style={s.row}><Label light>{trip.completed ? 'Completed' : 'In progress'}</Label>
        <Icon name={trip.completed ? 'checkmark.seal.fill' : 'airplane'} size={16} color="#fff" /></View>
        <T style={[s.title, s.white]}>{trip.name}</T>
        <T style={[s.small, s.white]}>{formatDay(trip.start)} \u2013 {formatDay(trip.end)}</T>
        <View style={[s.row, { justifyContent: 'flex-start' }]}><Flag code={trip.home} size={24} />
          <T style={[s.amount, s.white, { flexShrink: 1, fontSize: 26, lineHeight: 32 }]}>{money(total(model.records.filter((r): r is Expense => r.kind === 'expense' && r.tripId === trip.id)), trip.home)}</T></View>
      </Hero></Pressable>)}
    <Button title="Start a new trip" icon="plus" onPress={() => navigation.navigate('TripEdit', {})} />
  </Page>;
}
export function TripEditScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'TripEdit'>) {
  const model = useModelContext();
  const existing = model.records.find((r): r is Trip => r.kind === 'trip' && r.id === route.params.id);
  const [name, setName] = useState(existing?.name ?? '');
  const [start, setStart] = useState(existing?.start ?? localDate());
  const [end, setEnd] = useState(existing?.end ?? localDate());
  const [home, setHome] = useState(existing?.home ?? model.preferences.home);
  const [source, setSource] = useState(existing?.source ?? model.preferences.source);
  const [budget, setBudget] = useState(existing?.budget ? major(existing.budget, existing.home).replace('.', separator()) : '');
  const locked = existing && model.records.some(r => r.kind === 'expense' && r.tripId === existing.id);
  const tripLength = Math.max(1, Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000) + 1);
  const outside = existing ? model.records.filter(r => r.kind === 'expense' && !r.deleted && r.tripId === existing.id && outsideTrip(r.date, { start, end })).length : 0;
  const { c, s } = useTheme();
  return <Page><Title>{existing ? 'Edit trip.' : 'A new adventure.'}</Title>
    <Card>
      <Field label="Trip name" placeholder="Eight days in Japan" value={name} onChangeText={setName} maxLength={80} />
      <DateField label="Starts" testID="trip-start" value={start} onChange={next => { const range = adjustTripRange(next, end); setStart(range.start); setEnd(range.end); }} />
      <DateField label="Ends" testID="trip-end" value={end} minimumDate={start} onChange={setEnd} />
      <T style={s.muted}>{tripLength} {tripLength === 1 ? 'day' : 'days'}{outside ? ` / ${outside} recorded ${outside === 1 ? 'expense falls' : 'expenses fall'} outside these dates and will still count.` : ''}</T>
    </Card>
    {locked ? <Card style={s.row}><Icon name="lock.fill" size={16} color={c.muted} /><Flag code={home} size={20} /><T style={[s.muted, { flex: 1 }]}>Home currency: {home}. Locked to preserve recorded totals.</T></Card>
      : <CurrencyPicker label="Trip home currency" value={home} onChange={setHome} />}
    <CurrencyPicker label="First foreign currency" value={source} onChange={setSource} />
    <Field label={`Budget in ${home} (optional)`} placeholder="No budget is fine" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
    <Button title="Save trip" icon="checkmark" loading={model.busy} onPress={() => void model.attempt(async () => {
      const trip = tripSchema.parse({ kind: 'trip', id: existing?.id ?? randomUUID(), revision: existing?.revision ?? 0, deleted: false,
        name, home, source, start, end, budget: budget ? parseAmount(budget, home) : null, completed: existing?.completed ?? false });
      await model.save(trip); await model.updatePreferences({ activeTrip: trip.id, source });
      nav.goBack(); await model.syncNow();
    })} />
    {model.error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{model.error.message}</T> : null}
  </Page>;
}
