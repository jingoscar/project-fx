import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import Decimal from 'decimal.js';
import { categories, localDate, major, money, parseAmount, separator, total, tripSchema, type Expense, type Trip } from '../domain';
import { useModelContext } from '../model';
import { navigation, type Routes } from '../navigation';
import { Button, Card, Field, Label, Orbit, Page, T, Title, colors, s } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';

export function TripScreen() {
  const model = useModelContext();
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === model.preferences.activeTrip);
  const [filter, setFilter] = useState('');
  const [confirmFinish, setConfirmFinish] = useState(false);
  if (!trip) return <Page><Title>Your next trip.</Title><Card style={s.dark}><Orbit /><T style={[s.subtitle, s.white]}>Go further. Know the cost.</T></Card>
    <T style={s.muted}>Create a trip to keep every purchase together. You can use as many currencies as your itinerary needs.</T>
    <Button title="Create a trip" onPress={() => navigation.navigate('TripEdit', {})} />
    <Button secondary title="Choose from journal" onPress={() => navigation.navigate('Main', { screen: 'Journal' })} /></Page>;
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === trip.id);
  const spent = total(expenses);
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const balance = trip.budget ? new Decimal(trip.budget).sub(spent) : null;
  return <Page><View style={s.row}><Title>Your trip.</Title><Pressable accessibilityRole="button" onPress={() => navigation.navigate('TripEdit', { id: trip.id })}><T style={s.link}>Edit trip</T></Pressable></View>
    <Card style={s.dark}><Label light>{`${trip.start} - ${trip.end}`}</Label><T style={[s.title, s.white]}>{trip.name}</T><Orbit /><T style={[s.small, s.white]}>{trip.completed ? 'Completed' : 'Active'} / Home: {trip.home}</T></Card>
    <Card><Label>Recorded trip spend</Label><T style={s.amount}>{money(spent, trip.home)}</T>
      {balance && <><T style={s.small}>Budget: {money(trip.budget!, trip.home)}</T><View style={{ height: 6, borderRadius: 4, backgroundColor: colors.line }}><View style={{ height: 6, borderRadius: 4, backgroundColor: colors.blue, width: `${trip.budget === '0' ? 100 : Math.min(100, new Decimal(spent).div(trip.budget!).mul(100).toNumber())}%` }} /></View><T style={s.muted}>{money(balance.abs().toFixed(0), trip.home)} {balance.gte(0) ? 'remaining' : 'over budget'}</T></>}
      {!!missing && <T accessibilityRole="alert">{missing} unconverted expense(s) excluded from this total. Open them to add a rate.</T>}
    </Card>
    <Button title="Add expense" onPress={() => navigation.navigate('Main', { screen: 'Convert' })} />
    <Label>By category</Label>
    {categories.map(category => {
      const categoryTotal = total(expenses.filter(e => e.category === category));
      return categoryTotal !== '0' ? <View style={s.row} key={category}><T>{category}</T><T>{money(categoryTotal, trip.home)}</T></View> : null;
    })}
    <Field label="Find an expense" value={filter} onChangeText={setFilter} placeholder="Name, category or currency" />
    {!expenses.length && <T style={s.muted}>No purchases logged. Converting a price never adds one automatically.</T>}
    {[...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt))
      .filter(e => `${e.name} ${e.category} ${e.currency}`.toLowerCase().includes(filter.toLowerCase())).map(e =>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${e.name || e.category}`} key={e.id} style={s.entry} onPress={() => navigation.navigate('ExpenseEdit', { id: e.id })}>
          <View style={s.row}><T style={{ flex: 1, fontFamily: 'Poppins600' }}>{e.name || e.category}</T><T style={s.small}>{e.homeAmount === null ? 'Unconverted' : money(e.homeAmount, trip.home)}</T></View>
          <T style={s.muted}>{e.date} / {money(e.amount, e.currency)} / {e.actual ? 'Actual charge' : 'Saved estimate'}</T>
        </Pressable>)}
    <Button secondary title="Your trip story" onPress={() => {
      if (model.pro) navigation.navigate('Story', { tripId: trip.id });
      else navigation.navigate('Pro');
    }} />
    <Button secondary title={trip.completed ? 'Reopen trip' : 'Finish trip'} onPress={() => setConfirmFinish(true)} />
    {confirmFinish && <Card><T>{trip.completed ? 'Reopen this trip for more expenses?' : `Finish this trip with end date ${trip.end}? Edit the trip first if this date is incorrect. Your records remain editable and free to read.`}</T><Button title="Confirm" onPress={() => void model.attempt(async () => {
      await model.save({ ...trip, completed: !trip.completed }); setConfirmFinish(false); await model.syncNow();
    })} /><Button secondary title="Cancel" onPress={() => setConfirmFinish(false)} /></Card>}
  </Page>;
}
export function JournalScreen() {
  const model = useModelContext();
  const trips = model.records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted);
  return <Page><Title>Journal.</Title><Label>Everywhere you have been</Label>
    {!trips.length && <T style={s.muted}>Your trips will live here. All your records remain readable for free.</T>}
    {trips.map(trip => <Pressable key={trip.id} accessibilityRole="button" onPress={() => void model.attempt(async () => {
      await model.updatePreferences({ activeTrip: trip.id, source: trip.source }); navigation.navigate('Main', { screen: 'Trip' });
    })}><Card style={s.dark}><Label light>{trip.completed ? 'Completed' : 'In progress'}</Label><T style={[s.title, s.white]}>{trip.name}</T>
      <T style={[s.small, s.white]}>{trip.start} - {trip.end}</T><T style={[s.subtitle, s.white]}>{money(total(model.records.filter((r): r is Expense => r.kind === 'expense' && r.tripId === trip.id)), trip.home)}</T>
    </Card></Pressable>)}
    <Button title="Start a new trip" onPress={() => navigation.navigate('TripEdit', {})} />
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
  return <Page><Title>{existing ? 'Edit trip.' : 'A new adventure.'}</Title>
    <Field label="Trip name" placeholder="Eight days in Japan" value={name} onChangeText={setName} maxLength={80} />
    <Field label="Start date (YYYY-MM-DD)" value={start} onChangeText={setStart} />
    <Field label="End date (YYYY-MM-DD)" value={end} onChangeText={setEnd} />
    {locked ? <T>Home currency: {home}. Locked to preserve recorded totals.</T> : <CurrencyPicker label="Trip home currency" value={home} onChange={setHome} />}
    <CurrencyPicker label="First foreign currency" value={source} onChange={setSource} />
    <Field label={`Budget in ${home} (optional)`} placeholder="No budget is fine" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
    <Button title="Save trip" loading={model.busy} onPress={() => void model.attempt(async () => {
      const trip = tripSchema.parse({ kind: 'trip', id: existing?.id ?? randomUUID(), revision: existing?.revision ?? 0, deleted: false,
        name, home, source, start, end, budget: budget ? parseAmount(budget, home) : null, completed: existing?.completed ?? false });
      await model.save(trip); await model.updatePreferences({ activeTrip: trip.id, source });
      nav.goBack(); await model.syncNow();
    })} />
    {model.error ? <T accessibilityRole="alert">{model.error}</T> : null}
  </Page>;
}
