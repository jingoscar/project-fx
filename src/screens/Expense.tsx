import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { categories, convert, dateSchema, expenseSchema, formatDay, localDate, outsideTrip, major, money, parseAmount, rateAge, rateSchema, separator, tripCurrencies, tripStage, type Expense, type Piggy, type Trip } from '../domain';
import { useRate } from '../hooks';
import { useAction } from '../useAction';
import { RateStatus } from '../components/RatePill';
import { useModelContext } from '../model';
import { inputMessage } from '../errors';
import { navigation, openNewTrip, type Routes } from '../navigation';
import { ActionError, Button, Card, Chip, Field, Glass, Group, Hero, Icon, Label, Page, PendingStatus, Press, Sheet, T, Title, Toggle, categoryColors, categorySymbols, haptic, useTheme } from '../ui';
import { everydayExpenses, repeatActive } from '../everyday';
import { tripTint } from '../tint';
import { possibleDuplicate, rememberMerchant } from '../autolog';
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
  const [tripChoice, setTripChoice] = useState<string | null>();
  const [choosingTrip, setChoosingTrip] = useState(false);
  const newTripAfterSheet = useRef(false);
  // Sync rejects moving a saved expense between trips; Everyday ones may still move into a trip. New ones follow the last-used ledger.
  const originalTrip = original?.tripId ? trips.find(t => t.id === original.tripId) : undefined;
  const movable = !original || (original.tripId === null && !original.piggyId);
  const everydayOpen = model.everyday === 'open';
  const fallback = model.preferences.ledger === 'everyday' && everydayOpen ? null : trips.find(t => t.id === model.preferences.activeTrip) ?? trips[0] ?? null;
  const trip = !movable ? originalTrip ?? null : tripChoice !== undefined ? trips.find(t => t.id === tripChoice) ?? null : original ? null : fallback;
  const originalHome = originalTrip?.home ?? original?.rate?.home ?? model.preferences.home;
  const [id] = useState(original?.id ?? randomUUID());
  const [currency, setCurrency] = useState(original?.currency ?? route.params.currency ?? (trip ? trip.source : model.preferences.home));
  const [currencyPicked, setCurrencyPicked] = useState(false);
  // A new expense follows its ledger (including a trip just created from here) unless the user chose a currency themselves.
  useEffect(() => {
    if (original || currencyPicked) return;
    if (trip && !tripCurrencies(trip).includes(currency)) setCurrency(trip.source);
    if (!trip && !route.params.currency) setCurrency(model.preferences.home);
  }, [trip?.id]);
  const seeded = original?.amount ?? route.params.amount;
  const [amount, setAmount] = useState(seeded ? major(seeded, currency).replace('.', separator()) : '');
  const [name, setName] = useState(original?.name ?? '');
  const [note, setNote] = useState(original?.note ?? '');
  const [date, setDate] = useState(original?.date ?? localDate());
  const [category, setCategory] = useState(original?.category ?? model.preferences.lastCategory);
  const [manual, setManual] = useState('');
  const [actual, setActual] = useState(original?.actual && original.homeAmount ? major(original.homeAmount, originalHome).replace('.', separator()) : '');
  const [allowUnconverted, setAllowUnconverted] = useState(false);
  const [ackOld, setAckOld] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Unset until the user flips it, so saving never invents a mark; the switch shows the merchant's current state.
  const [repeatChoice, setRepeatChoice] = useState<boolean | undefined>(original?.repeat);
  const mutation = useAction('storage');
  const validDate = dateSchema.safeParse(date);
  const home = trip?.home ?? model.preferences.home;
  const reference = useRate(currency, home, validDate.success && date !== localDate() ? date : undefined);
  const { rate: fetched, message } = reference;
  let error = '';
  let rate = fetched;
  let minor = '0';
  let savedHome: string | null = null;
  // Fee estimates are gone; only a kept legacy home amount keeps the fee it was saved with.
  let fee = '0';
  try {
    minor = amount ? parseAmount(amount, currency) : '0';
    const unchanged = original && original.amount === minor && original.currency === currency && !manual && original.homeAmount !== null && originalHome === home;
    rate = unchanged ? original.rate : !original && date === localDate() && route.params.rate?.source === currency && route.params.rate.home === home ? route.params.rate : fetched;
    if (manual) rate = rateSchema.parse({ source: currency, home, value: manual.replace(separator(), '.'), provider: 'Manual', date, fetchedAt: new Date().toISOString() });
    const kept = unchanged && !(original.actual && !actual);
    if (kept) fee = original.fee;
    savedHome = kept ? original.homeAmount : rate || currency === home ? convert(minor, currency, home, rate) : null;
    if (actual) savedHome = parseAmount(actual, home);
    // An untouched empty field just keeps Confirm disabled; no error before the user has typed.
    if (minor === '0' && amount) error = 'Enter an amount greater than zero.';
    if (!validDate.success || date > localDate()) error = 'Use a valid expense date, no later than today.';
  } catch (e) { error = inputMessage(e, 'Check the amount, rate and date, then try again.'); }
  if (original?.tripId && !originalTrip) return <Page><ScreenHeader title="Trip removed." /><T style={s.muted}>This expense belongs to a trip that no longer exists.</T></Page>;
  // Everyday is Pro: without it, a purchase needs a trip, and existing Everyday entries stay stored but closed.
  if (!trip && !everydayOpen) return <Page><ScreenHeader title={original ? 'Everyday is Pro.' : 'No trip to log to.'} />
    {model.everyday === 'checking' ? <PendingStatus label="Checking your purchase..." /> : <>
      <T style={s.muted}>{original ? 'This purchase is kept safely in your Everyday ledger. Unlock Pro to view or edit it.'
        : 'There is no trip available to log this purchase to. Create a trip, or unlock Pro to log everyday spending outside trips.'}</T>
      {!original && <Button title="Create a trip" icon="plus" onPress={() => { nav.goBack(); openNewTrip(model.canCreateTrip, model.entitlementReady); }} />}
      <Button secondary={!original} title="Unlock Everyday with Pro" icon="sparkles" onPress={() => { nav.goBack(); navigation.navigate('Pro', { reason: 'everyday' }); }} />
    </>}
  </Page>;
  const stale = !!rate && rateAge(rate, date) > 7 && rate.provider !== 'Manual';
  const tint = trip ? tripTint(trip) : undefined;
  const duplicate = !!original && possibleDuplicate(original, model.records);
  return <Page tint={tint}><ScreenHeader title={original ? 'Edit expense.' : 'New expense.'} />
    {!movable ? <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}><Icon name={trip ? 'suitcase.fill' : 'banknote.fill'} size={13} color={c.muted} />
      <Label>{trip ? trip.name : `Piggybank deposit \u00b7 ${model.records.find((r): r is Piggy => r.kind === 'piggy' && r.id === original?.piggyId && !r.deleted)?.name ?? 'Everyday'}`}</Label></View>
      : <Press accessibilityRole="button" accessibilityLabel={`Ledger: ${trip?.name ?? 'Everyday'}`} accessibilityHint="Choose Everyday, another trip or start a new one"
        onPress={() => { haptic('select'); setChoosingTrip(true); }}>
        <Glass interactive style={[s.row, { minHeight: 56, paddingHorizontal: 14, justifyContent: 'flex-start' }]}>
          {trip ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tint }} /> : <Icon name="house.fill" size={13} color={c.ink} />}
          <View style={{ flex: 1 }}>
            <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>{trip ? 'Trip' : 'Ledger'}</T>
            <T numberOfLines={1} style={s.subtitle}>{trip?.name ?? 'Everyday'}</T>
          </View>
          <Icon name="chevron.up.chevron.down" size={14} color={c.muted} />
        </Glass>
      </Press>}
    {original?.review && <Card style={{ gap: 10 }}>
      <View style={[s.row, { justifyContent: 'flex-start' }]}><Icon name="wave.3.right" size={15} color={c.accent} /><T style={{ flex: 1, fontWeight: '600' }}>Logged from Apple Pay</T></View>
      <T style={[s.muted, duplicate && { color: c.warning }]}>{duplicate ? 'Another expense on this day has the same amount. If it\u2019s a repeat, delete one.' : 'Check the amount, category and ledger.'}</T>
      <Button secondary title="Looks right" icon="checkmark" loading={mutation.pending} onPress={() => mutation.run(async () => {
        await model.save({ ...original, review: false }, { merchantCategories: rememberMerchant(model.preferences.merchantCategories, original.name, original.category) });
        nav.goBack(); void model.syncNow();
      })} />
    </Card>}
    <Sheet visible={choosingTrip} onClose={() => setChoosingTrip(false)}
      onDismiss={() => { if (newTripAfterSheet.current) { newTripAfterSheet.current = false; openNewTrip(model.canCreateTrip, model.entitlementReady); } }}>
      <View style={[s.page, { paddingTop: 0, paddingBottom: 12 }]}><Title>Ledger.</Title></View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 14 }}>
        <Group>{everydayOpen && <Pressable accessibilityRole="button" accessibilityLabel="Choose Everyday" accessibilityState={{ selected: !trip }}
          style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}
          onPress={() => { haptic('select'); setTripChoice(null); setChoosingTrip(false); }}>
          <Icon name="house.fill" size={13} color={c.ink} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={1} style={s.subtitle}>Everyday</T>
            <T numberOfLines={1} style={s.muted}>{`Outside a trip \u00b7 ${model.preferences.home}`}</T>
          </View>
          {!trip && <Icon name="checkmark" size={16} color={c.accent} fallback={'\u2713'} />}
        </Pressable>}</Group>
        <Group>{trips.map(t => <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Choose ${t.name}`} accessibilityState={{ selected: t.id === trip?.id }}
          style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}
          onPress={() => { haptic('select'); setTripChoice(t.id); setChoosingTrip(false); }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tripTint(t) }} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={1} style={s.subtitle}>{t.name}</T>
            <T numberOfLines={1} style={s.muted}>{`${formatDay(t.start)} \u2013 ${formatDay(t.end)} \u00b7 ${t.home}`}</T>
          </View>
          {t.id === trip?.id && <Icon name="checkmark" size={16} color={c.accent} fallback={'\u2713'} />}
        </Pressable>)}</Group>
        <Button secondary title="New trip" icon="plus" onPress={() => {
          // On iOS the trip form is presented once this sheet has gone, so two modals never fight over the screen.
          setTripChoice(undefined); setChoosingTrip(false);
          if (Platform.OS === 'ios') newTripAfterSheet.current = true;
          else openNewTrip(model.canCreateTrip, model.entitlementReady);
        }} />
      </ScrollView>
    </Sheet>
    <CurrencyPicker label="Purchase currency" value={currency} onChange={code => { setCurrencyPicked(true); setCurrency(code); }} />
    <Field label="Original amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={major('0', currency).replace('.', separator())} />
    <Hero tint={tint} style={{ gap: 4 }}><T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{savedHome === null ? reference.loading ? 'Checking rate...' : 'Unconverted' : money(savedHome, home)}</T>
      <T style={[s.small, s.white]}>{actual ? 'Known actual home charge' : 'Saved estimate'}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>{rate ? `${rate.provider}: ${rate.date} / ${rate.value}` : message}</T></Hero>
    {!actual && !manual && rate === fetched && <RateStatus {...reference} />}
    <View style={s.wrap}>{categories.map(cat => <Chip key={cat} title={cat} icon={categorySymbols[cat]} selected={cat === category} tint={categoryColors[cat]} onPress={() => setCategory(cat)} />)}</View>
    <Card>
      <Field label="Name or merchant (optional)" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
      <DateField label="Expense date" testID="expense-date" value={date} maximumDate={localDate()} onChange={setDate} />
      {validDate.success && trip && outsideTrip(date, trip) && <T style={s.muted}>Outside {trip.name} ({formatDay(trip.start)} to {formatDay(trip.end)}). It will still count toward this trip.</T>}
    </Card>
    {!trip && !!name.trim() && <Card style={s.row}>
      <Icon name="arrow.triangle.2.circlepath" size={16} color={c.accent} />
      <View style={{ flex: 1 }}><T>Repeats monthly</T>
        <T style={s.muted}>Shows the next {name.trim()} charge under Coming up.</T></View>
      <Toggle accessibilityLabel="Repeats monthly" value={repeatChoice ?? repeatActive(everydayExpenses(model.records).filter(e => e.id !== id), name)}
        onValueChange={setRepeatChoice} />
    </Card>}
    <Card>
      <Field label={`Manual rate: ${home} per 1 ${currency} (optional)`} value={manual} onChangeText={setManual} keyboardType="decimal-pad" />
      <Field label={`Known actual ${home} charge (optional)`} value={actual} onChangeText={setActual} keyboardType="decimal-pad" />
    </Card>
    {savedHome === null && <Card style={s.row}><T style={{ flex: 1 }}>Save without conversion. Exclude from home total until a rate is added.</T><Toggle accessibilityLabel="Save unconverted" value={allowUnconverted} onValueChange={setAllowUnconverted} /></Card>}
    {stale && <Card style={s.row}><T style={{ flex: 1 }}>This rate is over 7 days old. Use it for this expense?</T><Toggle accessibilityLabel="Acknowledge old rate" value={ackOld} onValueChange={setAckOld} /></Card>}
    {error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{error}</T> : null}
    <Button title={original ? 'Save changes' : 'Confirm expense'} icon="checkmark" tint={tint} loading={mutation.pending}
      disabled={!!error || !amount || savedHome === null && !allowUnconverted || stale && !ackOld}
      onPress={() => mutation.run(async () => {
            const expense = expenseSchema.parse({ kind: 'expense', id, revision: original?.revision ?? 0, deleted: false,
              tripId: trip?.id ?? null, amount: minor, currency, homeAmount: savedHome, rate, fee, actual: !!actual, category, name: name.trim(), note, date,
              occurredAt: original?.occurredAt ?? new Date().toISOString(), timezone: original?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
              source: original?.source ?? 'manual', review: false, repeat: trip ? undefined : repeatChoice, piggyId: original?.piggyId });
            await model.save(expense, { lastCategory: category, merchantCategories: rememberMerchant(model.preferences.merchantCategories, expense.name, category) });
            nav.goBack();
            if (!original) navigation.navigate('Main', { screen: 'Convert', params: { reset: Date.now() } });
            void model.syncNow();
      })} />
    {original && <Button secondary destructive icon="trash" title="Delete expense" disabled={mutation.pending} onPress={() => setDeleting(true)} />}
    {deleting && original && <Card><T>Delete this recorded expense? Totals will update.</T><Button destructive title="Confirm deletion" loading={mutation.pending} onPress={() => mutation.run(async () => {
      await model.save({ ...original, deleted: true }); nav.goBack(); void model.syncNow();
    })} /><Button secondary title="Keep expense" onPress={() => setDeleting(false)} /></Card>}
    <ActionError error={mutation.error} />
  </Page>;
}
