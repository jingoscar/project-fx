import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { type NativeStackScreenProps } from '@react-navigation/native-stack';
import { BlurView } from 'expo-blur';
import { randomUUID } from 'expo-crypto';
import Decimal from 'decimal.js';
import { adjustTripRange, amount, categories, categoryTotals, csv, dateFromISO, finishDate, formatDay, freeTripLimit, localDate, major, outsideTrip, money, pace, parseAmount, separator, total,
  tripCount, tripCountries, tripDays, tripSchema, tripStage, countryCurrencies, type Expense, type Pace, type Trip, type TripStage } from '../domain';
import { countries, countryCodes, type CountryCode } from '../data/world';
import { useModelContext } from '../model';
import { UserError } from '../errors';
import { navigation, openNewTrip, type Routes } from '../navigation';
import { alpha, countryTint, tripColors, tripTint } from '../tint';
import { Badge, Button, Card, Field, Group, Hero, Icon, Label, ListRow, Meter, Orbit, Page, Press, ProTag, Segmented, Stat, T, categoryColors, categorySymbols, haptic, useTheme } from '../ui';
import { possibleDuplicate } from '../autolog';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { AppleSignIn, canPromoteSignIn } from '../components/AppleSignIn';
import { backgroundUri, backgroundsSupported, dropBackground, keepBackground, pickBackground } from '../services/backgrounds';
import { Flag } from '../components/Flag';
import { DateField } from '../components/DateField';
import type { HeaderAction } from '../components/ScreenHeader';
import { sharePdf, shareTextFile } from '../services/export';
import { reportHtml } from '../report';
import { MultiPicker } from '../components/MultiPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { WorldMap } from '../components/WorldMap';

const stageLabel: Record<TripStage, string> = { planned: 'Planned', active: 'In progress', visited: 'Completed' };
const stageSymbol = { planned: 'calendar', active: 'airplane', visited: 'checkmark.seal.fill' } as const;
const tripExpenses = (records: ReturnType<typeof useModelContext>['records'], tripId: string) =>
  records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === tripId);

function Flags({ codes, size = 22 }: { codes: CountryCode[]; size?: number }) {
  if (!codes.length) return null;
  return <View style={{ flexDirection: 'row' }}>
    {codes.slice(0, 5).map((code, i) => <View key={code} style={{ marginLeft: i ? -size / 3 : 0 }}><Flag code={code} size={size} /></View>)}
  </View>;
}
function StagePill({ trip }: { trip: Trip }) {
  const { s } = useTheme();
  const stage = tripStage(trip);
  return <View style={[s.pill, { minHeight: 26, paddingHorizontal: 10, backgroundColor: 'rgba(255,255,255,0.2)' }]}>
    <Icon name={stageSymbol[stage]} size={11} color="#fff" />
    <T style={[s.small, s.white, { fontWeight: '600' }]}>{stageLabel[stage]}</T>
  </View>;
}

export function TripScreen() {
  const model = useModelContext();
  const [ledger, setLedger] = useState(model.preferences.ledger);
  useEffect(() => setLedger(model.preferences.ledger), [model.preferences.ledger]);
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === model.preferences.activeTrip);
  const shown = ledger === 'trip' ? trip : undefined;
  const exporter = ledger === 'everyday' || shown ? exportAction(model, shown) : null;
  return <Page tint={shown ? tripTint(shown) : undefined}>
    <ScreenHeader title={ledger === 'everyday' ? 'Everyday.' : trip ? 'Your trip.' : 'Your next trip.'}
      actions={[...exporter ? [exporter] : [], ...shown ? [{ label: 'Edit trip', icon: 'pencil' as const, onPress: () => navigation.navigate('TripEdit', { id: shown.id }) }] : []]} />
    <Segmented options={ledgers} value={ledger} onChange={next => {
      setLedger(next); model.updatePreferences({ ledger: next }).catch(e => model.setError(e, 'storage'));
    }} />
    {ledger === 'everyday' ? <EverydayLedger /> : trip ? <TripLedger trip={trip} /> : <NoTrip />}
  </Page>;
}
// Pro-only. Everyone sees the menu so the feature is discoverable; picking an item without Pro opens the paywall.
function exportAction(model: ReturnType<typeof useModelContext>, trip: Trip | undefined): HeaderAction {
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === (trip?.id ?? null));
  const home = trip?.home ?? model.preferences.home;
  const dates = expenses.map(e => e.date).sort();
  const file = (trip?.name ?? 'Everyday').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'Pouchy';
  const run = (work: () => Promise<void>) => model.pro ? void model.attempt(work) : navigation.navigate('Pro', { reason: 'export' });
  return { label: 'Export', icon: 'square.and.arrow.up', onPress: () => {}, menu: [
    { label: 'PDF report', icon: 'doc.richtext', onPress: () => run(() => sharePdf(`${file}.pdf`, reportHtml({
      title: trip?.name ?? 'Everyday spending', home, expenses, monthly: !trip,
      subtitle: trip ? `${formatDay(trip.start)} \u2013 ${formatDay(trip.end)}` : dates.length ? `${formatDay(dates[0])} \u2013 ${formatDay(dates[dates.length - 1])}` : 'No purchases yet',
    }))) },
    { label: 'Spreadsheet (CSV)', icon: 'tablecells', onPress: () => run(() => shareTextFile(`${file}.csv`, csv({ home }, expenses), 'text/csv')) },
  ] };
}
const ledgers = [{ value: 'trip' as const, title: 'Trip' }, { value: 'everyday' as const, title: 'Everyday' }];
function NoTrip() {
  const model = useModelContext();
  const { s } = useTheme();
  return <>
    <Hero style={{ gap: 6 }}><Orbit height={150} /><T style={[s.display, s.white]}>Go further.{'\n'}Know the cost.</T></Hero>
    <T style={s.muted}>Create a trip to keep every purchase together. You can use as many currencies as your itinerary needs.</T>
    <Button title="Create a trip" icon="plus" onPress={() => openNewTrip(model.canCreateTrip)} />
    <Button secondary title="Choose from Passport" icon="globe.americas" onPress={() => navigation.navigate('Main', { screen: 'Passport' })} /></>;
}
function TripLedger({ trip }: { trip: Trip }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [filter, setFilter] = useState('');
  const [confirmFinish, setConfirmFinish] = useState(false);
  const tint = tripTint(trip);
  const expenses = tripExpenses(model.records, trip.id);
  const spent = total(expenses);
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const balance = trip.budget ? new Decimal(trip.budget).sub(spent) : null;
  const progress = trip.budget === '0' ? 100 : trip.budget ? new Decimal(spent).div(trip.budget).mul(100).toNumber() : 0;
  const days = tripDays(trip);
  const shown = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt))
    .filter(e => `${e.name} ${e.category} ${e.currency}`.toLowerCase().includes(filter.toLowerCase()));
  const byDay = shown.reduce<{ date: string; items: Expense[] }[]>((groups, e) => {
    const last = groups[groups.length - 1];
    if (last?.date === e.date) last.items.push(e); else groups.push({ date: e.date, items: [e] });
    return groups;
  }, []);
  const spread = categoryTotals(expenses).filter(x => x.spent !== '0');
  return <>
    <Hero tint={tint} image={backgroundUri(trip.background)} style={{ gap: 12 }}>
      <View style={s.row}><Label light>{`${formatDay(trip.start)} \u2013 ${formatDay(trip.end)}`}</Label><StagePill trip={trip} /></View>
      <View style={{ gap: 8 }}>
        <T numberOfLines={2} style={[s.title, s.white]}>{trip.name}</T>
        <View style={[s.row, { justifyContent: 'flex-start' }]}><Flags codes={tripCountries(trip)} /><T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>Totals in {trip.home}</T></View>
      </View>
      <View style={{ gap: 2, marginTop: 10 }}>
        <Label light>Recorded spend</Label>
        <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(spent, trip.home)}</T>
      </View>
      {balance && <View style={{ gap: 8 }}>
        <Meter value={progress} color="#fff" track="rgba(255,255,255,0.22)" label="Budget used" />
        <T style={[s.small, s.white]}>{balance.gte(0) ? `${money(balance.toFixed(0), trip.home)} left of ${money(trip.budget!, trip.home)}` : `${money(balance.abs().toFixed(0), trip.home)} over a ${money(trip.budget!, trip.home)} budget`}</T>
      </View>}
      <View style={[s.row, { marginTop: 4 }]}>
        <Stat light label={days === 1 ? 'day' : 'days'} value={String(days)} />
        <Stat light label={expenses.length === 1 ? 'purchase' : 'purchases'} value={String(expenses.length)} />
        <Stat light label="per day" value={amount(new Decimal(spent).div(days).toDecimalPlaces(0).toFixed(0), trip.home, { compact: true })} />
      </View>
    </Hero>
    {!!missing && <T accessibilityRole="alert" style={[s.muted, { color: c.danger }]}>{missing} unconverted expense(s) excluded from this total. Open them to add a rate.</T>}
    <Button title="Add expense" icon="plus" tint={tint} onPress={() => navigation.navigate('Main', { screen: 'Convert' })} />
    {trip.budget !== null && <PaceCard trip={trip} spent={spent} expenses={expenses} tint={tint} />}
    <Spread spread={spread} spent={spent} home={trip.home} />
    <Press onPress={() => { haptic('select'); if (model.pro) navigation.navigate('Story', { tripId: trip.id }); else navigation.navigate('Pro', { reason: 'story' }); }}
      accessibilityRole="button" accessibilityLabel="Your trip story">
      <Hero style={[s.row, { padding: 18 }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={[s.row, { justifyContent: 'flex-start' }]}><Label light>Trip story</Label>{!model.pro && <ProTag light />}</View>
          <T style={[s.heading, s.white]}>Relive {trip.name}</T>
        </View>
        <Icon name="play.circle.fill" size={34} color="#fff" />
      </Hero>
    </Press>
    {!!expenses.length && <Field label="Find an expense" value={filter} onChangeText={setFilter} placeholder="Search" />}
    {!expenses.length && <T style={s.muted}>No purchases logged. Converting a price never adds one automatically.</T>}
    {byDay.map(day => <View key={day.date} style={{ gap: 8 }}>
      <View style={[s.row, { paddingHorizontal: 4 }]}><Label>{formatDay(day.date)}</Label>
        <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{money(total(day.items), trip.home)}</T></View>
      <Group>{day.items.map(e => <ExpenseRow key={e.id} expense={e} home={trip.home} duplicate={possibleDuplicate(e, model.records)} />)}</Group>
    </View>)}
    <Button secondary title={trip.completed ? 'Reopen trip' : 'Finish trip'} icon={trip.completed ? 'arrow.uturn.backward' : 'flag.checkered'} onPress={() => setConfirmFinish(true)} />
    {confirmFinish && <Card><T>{trip.completed ? 'Reopen this trip for more expenses?' : `Finish this trip on ${formatDay(finishDate(trip))}? Your records remain editable and free to read.${tripCountries(trip).length ? '' : ' Add destinations in Edit trip to see it on your Passport map.'}`}</T><Button title="Confirm" onPress={() => model.attempt(async () => {
      await model.save(trip.completed ? { ...trip, completed: false } : { ...trip, completed: true, end: finishDate(trip) }); setConfirmFinish(false); await model.syncNow();
    })} /><Button secondary title="Cancel" onPress={() => setConfirmFinish(false)} /></Card>}
  </>;
}
// Spending outside any trip, valued in the preferred home currency and summarised by calendar month.
function EverydayLedger() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [filter, setFilter] = useState('');
  const home = model.preferences.home;
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === null);
  const valuedIn = (e: Expense) => e.rate?.home ?? home;
  const today = localDate();
  const month = expenses.filter(e => e.date.startsWith(today.slice(0, 7)) && valuedIn(e) === home);
  const spent = total(month);
  const missing = month.filter(e => e.homeAmount === null).length;
  const review = expenses.filter(e => e.review).length;
  const spread = categoryTotals(month).filter(x => x.spent !== '0');
  const shown = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt))
    .filter(e => `${e.name} ${e.category} ${e.currency}`.toLowerCase().includes(filter.toLowerCase()));
  const byDay = shown.reduce<{ date: string; items: Expense[] }[]>((groups, e) => {
    const last = groups[groups.length - 1];
    if (last?.date === e.date) last.items.push(e); else groups.push({ date: e.date, items: [e] });
    return groups;
  }, []);
  return <>
    <Hero style={{ gap: 12 }}>
      <Label light>{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(dateFromISO(today))}</Label>
      <View style={{ gap: 2 }}>
        <Label light>Spent this month</Label>
        <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(spent, home)}</T>
      </View>
      <View style={[s.row, { marginTop: 4 }]}>
        <Stat light label={month.length === 1 ? 'purchase' : 'purchases'} value={String(month.length)} />
        <Stat light label="per day" value={amount(new Decimal(spent).div(Number(today.slice(8))).toDecimalPlaces(0).toFixed(0), home, { compact: true })} />
        <Stat light label="to check" value={String(review)} />
      </View>
    </Hero>
    {!!missing && <T accessibilityRole="alert" style={[s.muted, { color: c.danger }]}>{missing} unconverted expense(s) excluded from this total. Open them to add a rate.</T>}
    <Button title="Add expense" icon="plus" onPress={() => navigation.navigate('ExpenseEdit', { currency: home })} />
    {!model.preferences.autoLog && <Press accessibilityRole="button" accessibilityLabel="Set up Apple Pay auto-log" onPress={() => { haptic('select'); navigation.navigate('AutoLog'); }}>
      <Card style={s.row}>
        <Badge icon="wave.3.right" />
        <View style={{ flex: 1, gap: 2 }}><T style={{ fontWeight: '600' }}>Log Apple Pay automatically</T>
          <T style={s.muted}>Every tap lands here, or in the trip you're on.</T></View>
        <Icon name="chevron.right" size={13} color={c.muted} fallback={'\u203a'} />
      </Card>
    </Press>}
    <Spread spread={spread} spent={spent} home={home} />
    {!!expenses.length && <Field label="Find an expense" value={filter} onChangeText={setFilter} placeholder="Search" />}
    {!expenses.length && <T style={s.muted}>Groceries, coffee, the commute. Spending outside your trips lives here.</T>}
    {byDay.map(day => <View key={day.date} style={{ gap: 8 }}>
      <View style={[s.row, { paddingHorizontal: 4 }]}><Label>{formatDay(day.date)}</Label>
        <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{money(total(day.items.filter(e => valuedIn(e) === home)), home)}</T></View>
      <Group>{day.items.map(e => <ExpenseRow key={e.id} expense={e} home={valuedIn(e)} duplicate={possibleDuplicate(e, model.records)} />)}</Group>
    </View>)}
  </>;
}
function Spread({ spread, spent, home }: { spread: ReturnType<typeof categoryTotals>; spent: string; home: Trip['home'] }) {
  const { s } = useTheme();
  if (!spread.length) return null;
  return <Card style={{ gap: 14 }}>
    <Label>Where it went</Label>
    <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 }}>
      {spread.map(({ category, spent: part }) => <View key={category} style={{ flex: new Decimal(part).toNumber(), backgroundColor: categoryColors[category] }} />)}
    </View>
    {spread.map(({ category, spent: part }) => <View key={category} style={s.row}>
      <Icon name={categorySymbols[category]} size={14} color={categoryColors[category]} />
      <T style={{ flex: 1 }}>{category}</T>
      <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{new Decimal(part).div(spent).mul(100).toFixed(0)}%</T>
      <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'], minWidth: 96, textAlign: 'right' }}>{money(part, home)}</T>
    </View>)}
  </Card>;
}
function ExpenseRow({ expense: e, home, duplicate }: { expense: Expense; home: Trip['home']; duplicate: boolean }) {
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
const paceCopy = (p: Pace, home: Trip['home'], trip: Trip) => ({
  upcoming: { icon: 'calendar' as const, tone: 'muted' as const, text: `Starts ${formatDay(trip.start)}. That's the daily pace across ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'}.` },
  steady: { icon: 'checkmark.circle.fill' as const, tone: 'success' as const, text: 'On pace. Spending is within an even daily plan.' },
  fast: { icon: 'exclamationmark.circle.fill' as const, tone: 'warning' as const, text: `Ahead of plan. An even daily pace would be ${money(p.expected, home)} by today.` },
  over: { icon: 'xmark.octagon.fill' as const, tone: 'danger' as const, text: `Over budget by ${money(new Decimal(p.remaining).abs().toFixed(0), home)}.` },
})[p.status];
// Pro: a daily allowance and an honest read on pace, plus per-category budgets. Free users with a budget see what it would show.
function PaceCard({ trip, spent, expenses, tint }: { trip: Trip; spent: string; expenses: Expense[]; tint: string }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  if (!model.pro) return <Press accessibilityRole="button" accessibilityLabel="Budget pacing, a Pro feature" onPress={() => { haptic('select'); navigation.navigate('Pro', { reason: 'pace' }); }}>
    <Card style={s.row}>
      <Badge icon="gauge.with.needle.fill" color={tint} />
      <View style={{ flex: 1, gap: 2 }}><View style={[s.row, { justifyContent: 'flex-start' }]}><T style={{ fontWeight: '600' }}>Budget pacing</T><ProTag /></View>
        <T style={s.muted}>See what you can spend each day and set category budgets.</T></View>
      <Icon name="chevron.right" size={13} color={c.muted} fallback={'\u203a'} />
    </Card>
  </Press>;
  const p = pace(trip, spent);
  if (!p) return null;
  const copy = paceCopy(p, trip.home, trip);
  const toneColor = { muted: c.muted, success: c.success, warning: c.warning, danger: c.danger }[copy.tone];
  const budgeted = categories.flatMap(category => trip.budgets[category] ? [{ category, budget: trip.budgets[category]!, spent: total(expenses.filter(e => e.category === category)) }] : []);
  return <Card style={{ gap: 12 }}>
    <View style={s.row}><Label>Pace</Label><ProTag /></View>
    {p.daily !== null ? <View style={{ gap: 2 }}>
      <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, { fontSize: 32, lineHeight: 40 }]}>{money(p.daily, trip.home)}</T>
      <T style={s.muted}>per day for the {p.daysLeft === 1 ? 'last day' : `${p.daysLeft} days left`}, today included</T>
    </View> : <T style={s.heading}>{new Decimal(p.remaining).gte(0) ? `Ended ${money(p.remaining, trip.home)} under budget.` : 'Trip ended.'}</T>}
    {(p.daily !== null || p.status === 'over') && <View style={[s.row, { justifyContent: 'flex-start', alignItems: 'flex-start' }]}>
      <Icon name={copy.icon} size={16} color={toneColor} /><T style={[s.muted, { flex: 1, color: copy.tone === 'muted' ? c.muted : c.ink }]}>{copy.text}</T>
    </View>}
    {!!budgeted.length && <View style={{ gap: 12, marginTop: 4 }}>
      <View style={[s.separator, { marginLeft: 0 }]} />
      {budgeted.map(b => {
        const used = new Decimal(b.budget).gt(0) ? new Decimal(b.spent).div(b.budget).mul(100).toNumber() : 100;
        const over = new Decimal(b.spent).gt(b.budget);
        return <View key={b.category} style={{ gap: 6 }}>
          <View style={s.row}><View style={[s.row, { gap: 8 }]}><Icon name={categorySymbols[b.category]} size={14} color={categoryColors[b.category]} /><T>{b.category}</T></View>
            <T style={[s.muted, { fontVariant: ['tabular-nums'] }, over && { color: c.danger }]}>{money(b.spent, trip.home)} / {money(b.budget, trip.home)}</T></View>
          <Meter value={used} color={over ? c.danger : tint} height={6} label={`${b.category} budget used`} />
        </View>;
      })}
    </View>}
    {!budgeted.length && <T accessibilityRole="link" style={s.link} onPress={() => navigation.navigate('TripEdit', { id: trip.id })}>Add category budgets</T>}
  </Card>;
}

// Every trip, newest first: planned and active trips lead, completed trips follow as stamps in the passport.
export function PassportScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const order: Record<TripStage, number> = { active: 0, planned: 1, visited: 2 };
  const trips = model.records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted)
    .sort((a, b) => order[tripStage(a)] - order[tripStage(b)] || b.start.localeCompare(a.start));
  const travelled = trips.filter(t => tripStage(t) !== 'planned');
  const visited = [...new Set(travelled.flatMap(tripCountries))];
  const planned = [...new Set(trips.filter(t => tripStage(t) === 'planned').flatMap(tripCountries))].filter(code => !visited.includes(code));
  const continents = new Set(visited.map(code => countries[code].continent)).size;
  const daysAway = travelled.reduce((sum, t) => sum + tripDays(t), 0);
  const used = tripCount(model.records);
  const map = <WorldMap visited={visited.map(code => [code, countryTint(code)])} planned={planned} />;
  return <Page><ScreenHeader title="Passport." actions={[{ label: 'New trip', icon: 'plus', onPress: () => openNewTrip(model.canCreateTrip) }]} />
    {model.pro ? <Hero style={{ gap: 14 }}>
      <View style={s.row}><Label light>Your world</Label><ProTag light /></View>
      {map}
      <View style={s.row}>
        <Stat light label={visited.length === 1 ? 'country' : 'countries'} value={String(visited.length)} />
        <Stat light label={continents === 1 ? 'continent' : 'continents'} value={`${continents}/7`} />
        <Stat light label={travelled.length === 1 ? 'trip' : 'trips'} value={String(travelled.length)} />
        <Stat light label="days away" value={String(daysAway)} />
      </View>
      {!visited.length && <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>Add destinations to a trip and they fill in here once it begins.</T>}
    </Hero> : <Press accessibilityRole="button" accessibilityLabel="World map, a Pro feature" onPress={() => { haptic('select'); navigation.navigate('Pro', { reason: 'map' }); }}>
      <Hero style={{ padding: 0 }}>
        <View style={{ padding: 22 }}>{map}</View>
        {Platform.OS === 'ios' && <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.25)' }]}>
          <ProTag light />
          <T style={[s.heading, s.white, { textAlign: 'center' }]}>See your world fill in</T>
          <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>Countries, continents and days away.</T>
        </View>
      </Hero>
    </Press>}
    {!model.pro && <Card style={{ gap: 8 }}>
      <View style={s.row}><T style={{ fontWeight: '600' }}>{Math.min(used, freeTripLimit)} of {freeTripLimit} free trips used</T>
        {used >= freeTripLimit && <T style={s.link} onPress={() => navigation.navigate('Pro', { reason: 'trips' })}>Go unlimited</T>}</View>
      <Meter value={(used / freeTripLimit) * 100} color={used >= freeTripLimit ? c.accent : c.ink} height={6} label="Free trips used" />
      <T style={s.muted}>Every trip you create stays readable and editable, whatever happens.</T>
    </Card>}
    <Label>Every trip</Label>
    {!trips.length && <T style={s.muted}>Your trips will live here. All your records remain readable for free.</T>}
    {trips.map(trip => <Press key={trip.id} scale={0.98} accessibilityRole="button" accessibilityLabel={`Open ${trip.name}`}
      onPress={() => { haptic('select'); void model.attempt(async () => {
        await model.updatePreferences({ activeTrip: trip.id, source: trip.source, ledger: 'trip' }); navigation.navigate('Main', { screen: 'Trip' });
      }); }}>
      <Hero tint={tripTint(trip)} image={backgroundUri(trip.background)} style={{ gap: 8 }}>
        <View style={s.row}><Label light>{`${formatDay(trip.start)} \u2013 ${formatDay(trip.end)}`}</Label><StagePill trip={trip} /></View>
        <T numberOfLines={2} style={[s.title, s.white, { fontSize: 26, lineHeight: 34 }]}>{trip.name}</T>
        <View style={[s.row, { justifyContent: 'flex-start' }]}><Flags codes={tripCountries(trip)} size={24} />
          <T adjustsFontSizeToFit numberOfLines={1} style={[s.stat, s.white, { flexShrink: 1 }]}>{money(total(tripExpenses(model.records, trip.id)), trip.home)}</T></View>
      </Hero>
    </Press>)}
    <Button title="Start a new trip" icon="plus" onPress={() => openNewTrip(model.canCreateTrip)} />
  </Page>;
}
const countryItems = [...countryCodes].sort((a, b) => countries[a].name.localeCompare(countries[b].name))
  .map(code => ({ code, title: countries[code].name, detail: countries[code].currencies.join(', ') || 'No currency listed' }));
const minorText = (minor: string, currency: Trip['home']) => major(minor, currency).replace('.', separator());

export function TripEditScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'TripEdit'>) {
  const model = useModelContext();
  const existing = model.records.find((r): r is Trip => r.kind === 'trip' && r.id === route.params.id);
  // Decided once on open: saving the new trip changes the count, and the form must not flip to a paywall mid-save.
  const [allowed] = useState(() => !!existing || model.canCreateTrip);
  const [id] = useState(() => existing?.id ?? randomUUID());
  const [color, setColor] = useState(existing?.color);
  const [background, setBackground] = useState(existing?.background);
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState(existing?.name ?? '');
  const [start, setStart] = useState(existing?.start ?? localDate());
  const [end, setEnd] = useState(existing?.end ?? localDate());
  const [home, setHome] = useState(existing?.home ?? model.preferences.home);
  const [source, setSource] = useState(existing?.source ?? model.preferences.source ?? model.preferences.home);
  const [places, setPlaces] = useState<CountryCode[]>(existing?.countries ?? route.params.countries ?? []);
  const [budget, setBudget] = useState(existing?.budget ? minorText(existing.budget, existing.home) : '');
  const [budgets, setBudgets] = useState<Partial<Record<Expense['category'], string>>>(() =>
    Object.fromEntries(categories.flatMap(cat => existing?.budgets[cat] ? [[cat, minorText(existing.budgets[cat]!, existing.home)]] : [])));
  const locked = existing && model.records.some(r => r.kind === 'expense' && r.tripId === existing.id);
  const tripLength = Math.max(1, Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000) + 1);
  const outside = existing ? model.records.filter(r => r.kind === 'expense' && !r.deleted && r.tripId === existing.id && outsideTrip(r.date, { start, end })).length : 0;
  const { c, s } = useTheme();
  if (!allowed) return <Page><ScreenHeader title="New trip." />
    <Hero style={{ gap: 8 }}><Label light>{`${freeTripLimit} of ${freeTripLimit} free trips used`}</Label><T style={[s.display, s.white]}>Ready for{'\n'}the next one?</T></Hero>
    <T style={s.muted}>Free includes {freeTripLimit} trips. Pro unlocks unlimited trips with a one-time purchase. Your existing trips stay fully open either way.</T>
    <Button title="See Pro" icon="sparkles" onPress={() => navigation.navigate('Pro', { reason: 'trips' })} />
  </Page>;
  const named = places.map(code => countries[code].name);
  const pair = named.join(' & ');
  const title = name.trim() || (named.length === 0 ? 'New trip' : named.length === 1 ? named[0]
    : named.length === 2 && pair.length <= 80 ? pair : `${named[0]} + ${named.length - 1} more`);
  const preview = tripSchema.safeParse({ kind: 'trip', id, revision: 0, deleted: false, name: title, home, source, start, end: end < start ? start : end, budget: null, completed: false, countries: places });
  const auto = preview.success ? tripTint(preview.data) : tripTint(null);
  const tint = color ?? auto;
  const swatches: [string, string | undefined][] = [['Automatic', undefined], ...Object.entries(tripColors)];
  return <Page tint={tint}><ScreenHeader title={existing ? 'Edit trip.' : 'New trip.'} />
    <Hero tint={tint} image={picked ?? backgroundUri(background)} style={{ gap: 6 }}>
      <Label light>{`${formatDay(start)} \u2013 ${formatDay(end)} / ${tripLength} ${tripLength === 1 ? 'day' : 'days'}`}</Label>
      <T numberOfLines={2} style={[s.title, s.white]}>{title}</T>
      <Flags codes={places} />
    </Hero>
    <Card>
      <Field label="Trip name" placeholder="Optional" value={name} onChangeText={setName} maxLength={80} />
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}><DateField label="Start date" testID="trip-start" value={start} onChange={next => { const range = adjustTripRange(next, end); setStart(range.start); setEnd(range.end); }} /></View>
        <View style={{ flex: 1 }}><DateField label="End date" testID="trip-end" value={end} minimumDate={start} onChange={setEnd} /></View>
      </View>
      {!!outside && <T style={s.muted}>{outside} recorded {outside === 1 ? 'expense falls' : 'expenses fall'} outside these dates and will still count.</T>}
    </Card>
    <MultiPicker label="Destinations" hint="Sets the trip's color and fills in your Passport map." sheetTitle="Destinations." searchLabel="Search countries" items={countryItems} selected={places}
      onChange={next => {
        if (next.length > 60) return;
        setPlaces(next);
        // A new trip's first destination suggests its foreign currency; an existing trip keeps what the user chose.
        const suggested = !existing && next.length && !places.length ? countryCurrencies(next[0])[0] : undefined;
        if (suggested && suggested !== home) setSource(suggested);
      }} />
    <Card style={{ gap: 12 }}>
      <Label>{backgroundsSupported ? 'Colour & photo' : 'Colour'}</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {swatches.map(([label, hex]) => {
          const selected = color === hex;
          return <Press key={label} scale={0.9} accessibilityRole="button" accessibilityLabel={hex ? `${label} colour` : 'Automatic colour from destination'}
            accessibilityState={{ selected }} onPress={() => { haptic('select'); setColor(hex); }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, padding: 3, borderWidth: 2, borderColor: selected ? hex ?? auto : 'transparent' }}>
              <View style={{ flex: 1, borderRadius: 14, backgroundColor: hex ?? auto, alignItems: 'center', justifyContent: 'center' }}>
                {!hex && <Icon name="wand.and.stars" size={13} color="#fff" fallback="A" />}
              </View>
            </View>
          </Press>;
        })}
      </View>
      {backgroundsSupported && <View style={[s.row, { justifyContent: 'flex-start', gap: 8 }]}>
        <Button secondary icon="photo" title={picked || background ? 'Change photo' : 'Add background photo'}
          onPress={() => void model.attempt(async () => { const uri = await pickBackground(); if (uri) setPicked(uri); })} />
        {(picked || background) && <Button secondary destructive icon="trash" title="Remove" onPress={() => { setPicked(null); setBackground(undefined); }} />}
      </View>}
    </Card>
    {locked ? <Card style={s.row}><Icon name="lock.fill" size={16} color={c.muted} /><Flag code={home} size={20} /><T style={[s.muted, { flex: 1 }]}>Home currency: {home}. Locked to preserve recorded totals.</T></Card>
      : <CurrencyPicker label="Trip home currency" value={home} onChange={setHome} />}
    <CurrencyPicker label="First foreign currency" value={source} onChange={setSource} />
    <Field label={`Budget in ${home} (optional)`} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
    {model.pro ? <Card style={{ gap: 12 }}>
      <View style={s.row}><Label>Category budgets (optional)</Label><ProTag /></View>
      {categories.map(cat => <Field key={cat} label={`${cat} in ${home}`} value={budgets[cat] ?? ''} keyboardType="decimal-pad"
        onChangeText={text => setBudgets(current => ({ ...current, [cat]: text }))} />)}
    </Card> : <Group><ListRow icon="slider.horizontal.3" title="Category budgets and daily pace" detail="Pro" onPress={() => navigation.navigate('Pro', { reason: 'pace' })} /></Group>}
    <Button title="Save trip" icon="checkmark" tint={tint} onPress={() => model.attempt(async () => {
      // Re-checked at save: another device may have synced trips in while this form was open.
      if (!existing && !model.canCreateTrip) throw new UserError(`Free includes ${freeTripLimit} trips. Unlock Pro for unlimited trips.`);
      const parsedBudgets = Object.fromEntries(categories.flatMap(cat => budgets[cat]?.trim() ? [[cat, parseAmount(budgets[cat]!, home)]] : []));
      const photo = picked ? await keepBackground(id, picked) : background;
      const trip = tripSchema.parse({ kind: 'trip', id, revision: existing?.revision ?? 0, deleted: false,
        name: title, home, source, start, end, budget: budget ? parseAmount(budget, home) : null, completed: existing?.completed ?? false,
        currencies: existing?.currencies ?? [], countries: places, color, background: photo,
        // Free users can't see category budgets, so their edits keep whatever a Pro device stored.
        budgets: model.pro ? parsedBudgets : existing?.budgets ?? {} });
      await model.save(trip); await model.updatePreferences({ activeTrip: trip.id, source, ledger: 'trip' });
      if (existing?.background !== photo) dropBackground(existing?.background);
      nav.goBack(); await model.syncNow();
    })} />
    {!existing && canPromoteSignIn(model.namespace) && <Card style={{ gap: 12 }}>
      <View style={[s.row, { justifyContent: 'flex-start', alignItems: 'flex-start' }]}><Badge icon="icloud.fill" />
        <View style={{ flex: 1, gap: 2 }}><T style={{ fontWeight: '600' }}>Back up your trips</T>
          <T style={s.muted}>Sign in to keep every trip safe and on all your devices. Free and optional.</T></View></View>
      <AppleSignIn />
    </Card>}
    {model.error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{model.error.message}</T> : null}
  </Page>;
}
