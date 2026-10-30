import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { categories, convert, dateSchema, expenseSchema, formatDay, localDate, outsideTrip, major, money, parseAmount, rateAge, rateSchema, separator, tripCurrencies, tripStage, type Expense, type Trip } from '../domain';
import { useRate } from '../hooks';
import { useModelContext } from '../model';
import { inputMessage } from '../errors';
import { navigation, openNewTrip, type Routes } from '../navigation';
import { Button, Card, Chip, Field, Glass, Group, Hero, Icon, Label, Page, Press, Sheet, T, Title, Toggle, categorySymbols, haptic, useTheme } from '../ui';
import { tripTint } from '../tint';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { DateField } from '../components/DateField';
import { ScreenHeader } from '../components/ScreenHeader';

const stageOrder = { active: 0, planned: 1, visited: 2 };

export function ExpenseScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'ExpenseEdit'>) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const original = model.records.find((r): r is Expense => r.kind === 'expense' && r.id === route.params.id);
  const trips = model.records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted)
    .sort((a, b) => stageOrder[tripStage(a)] - stageOrder[tripStage(b)] || b.start.localeCompare(a.start));
  const [tripChoice, setTripChoice] = useState<string | null>(null);
  const [choosingTrip, setChoosingTrip] = useState(false);
  const newTripAfterSheet = useRef(false);
  // Saved expenses can't move between trips (sync rejects it); new ones default to the active trip, else the most relevant.
  const trip = original ? trips.find(t => t.id === original.tripId)
    : trips.find(t => t.id === (tripChoice ?? model.preferences.activeTrip)) ?? trips[0];
  const [id] = useState(original?.id ?? randomUUID());
  const [currency, setCurrency] = useState(original?.currency ?? route.params.currency ?? trip?.source ?? model.preferences.source);
  const [currencyPicked, setCurrencyPicked] = useState(false);
  // A new expense follows its trip (including one just created from here) unless the user chose a currency themselves.
  useEffect(() => {
    if (!original && !currencyPicked && trip && !tripCurrencies(trip).includes(currency)) setCurrency(trip.source);
  }, [trip?.id]);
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
  if (!trip) return <Page><ScreenHeader title="No trip yet." /><T style={s.subtitle}>Choose a trip first.</T><T>Your expense draft stays here while you create a trip.</T>
    <Button title="Create a trip" icon="plus" onPress={() => openNewTrip(model.canCreateTrip)} />
    <T style={s.muted}>Or cancel and select an existing trip from Passport.</T></Page>;
  const stale = !!rate && rateAge(rate, date) > 7 && rate.provider !== 'Manual';
  const tint = tripTint(trip);
  return <Page tint={tint}><ScreenHeader title={original ? 'Edit expense.' : 'New expense.'} />
    {original ? <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}><Icon name="suitcase.fill" size={13} color={c.muted} /><Label>{trip.name}</Label></View>
      : <Press accessibilityRole="button" accessibilityLabel={`Trip: ${trip.name}`} accessibilityHint="Choose another trip or start a new one"
        onPress={() => { haptic('select'); setChoosingTrip(true); }}>
        <Glass interactive style={[s.row, { minHeight: 56, paddingHorizontal: 14, justifyContent: 'flex-start' }]}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tint }} />
          <View style={{ flex: 1 }}>
            <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>Trip</T>
            <T numberOfLines={1} style={s.subtitle}>{trip.name}</T>
          </View>
          <Icon name="chevron.up.chevron.down" size={14} color={c.muted} />
        </Glass>
      </Press>}
    <Sheet visible={choosingTrip} onClose={() => setChoosingTrip(false)}
      onDismiss={() => { if (newTripAfterSheet.current) { newTripAfterSheet.current = false; openNewTrip(model.canCreateTrip); } }}>
      <View style={[s.page, { paddingTop: 0, paddingBottom: 12 }]}><Title>Trip.</Title></View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 14 }}>
        <Group>{trips.map(t => <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Choose ${t.name}`} accessibilityState={{ selected: t.id === trip.id }}
          style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}
          onPress={() => { haptic('select'); setTripChoice(t.id); setChoosingTrip(false); }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tripTint(t) }} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={1} style={s.subtitle}>{t.name}</T>
            <T numberOfLines={1} style={s.muted}>{`${formatDay(t.start)} \u2013 ${formatDay(t.end)} \u00b7 ${t.home}`}</T>
          </View>
          {t.id === trip.id && <Icon name="checkmark" size={16} color={c.accent} fallback={'\u2713'} />}
        </Pressable>)}</Group>
        <Button secondary title="New trip" icon="plus" onPress={() => {
          // On iOS the trip form is presented once this sheet has gone, so two modals never fight over the screen.
          setTripChoice(null); setChoosingTrip(false);
          if (Platform.OS === 'ios') newTripAfterSheet.current = true;
          else openNewTrip(model.canCreateTrip);
        }} />
      </ScrollView>
    </Sheet>
    <CurrencyPicker label="Purchase currency" value={currency} onChange={code => { setCurrencyPicked(true); setCurrency(code); }} />
    <Field label="Original amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
    <Hero tint={tint} style={{ gap: 4 }}><T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{savedHome === null ? 'Unconverted' : money(savedHome, home)}</T>
      <T style={[s.small, s.white]}>{actual ? 'Known actual home charge' : `Saved estimate / ${fee}% fee`}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>{rate ? `${rate.provider}: ${rate.date} / ${rate.value}` : message}</T></Hero>
    <View style={s.wrap}>{categories.map(cat => <Chip key={cat} title={cat} icon={categorySymbols[cat]} selected={cat === category} tint={tint} onPress={() => setCategory(cat)} />)}</View>
    <Card>
      <Field label="Name or merchant (optional)" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
      <DateField label="Expense date" testID="expense-date" value={date} maximumDate={localDate()} onChange={setDate} />
      {validDate.success && outsideTrip(date, trip) && <T style={s.muted}>Outside {trip.name} ({formatDay(trip.start)} to {formatDay(trip.end)}). It will still count toward this trip.</T>}
    </Card>
    <Card>
      <Field label={`Manual rate: ${home} per 1 ${currency} (optional)`} value={manual} onChangeText={setManual} keyboardType="decimal-pad" />
      <Field label={`Known actual ${home} charge (optional)`} value={actual} onChangeText={setActual} keyboardType="decimal-pad" />
    </Card>
    {savedHome === null && <Card style={s.row}><T style={{ flex: 1 }}>Save without conversion. Exclude from home total until a rate is added.</T><Toggle accessibilityLabel="Save unconverted" value={allowUnconverted} onValueChange={setAllowUnconverted} /></Card>}
    {stale && <Card style={s.row}><T style={{ flex: 1 }}>This rate is over 7 days old. Use it for this expense?</T><Toggle accessibilityLabel="Acknowledge old rate" value={ackOld} onValueChange={setAckOld} /></Card>}
    {error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{error}</T> : null}
    <Button title={original ? 'Save changes' : 'Confirm expense'} icon="checkmark" tint={tint} loading={model.busy}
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
