import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import DateTimePicker from '@react-native-community/datetimepicker';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { randomUUID } from 'expo-crypto';
import Decimal from 'decimal.js';
import { depositSchema, expenseSchema, formatDay, localDate, major, money, parseAmount, piggySchema, separator,
  type Piggy, type Reminder } from '../domain';
import { activePiggies, piggyDeposits, piggyEntries, piggyExpenses, piggyStatus } from '../piggy';
import { useModelContext } from '../model';
import { useAction } from '../useAction';
import { UserError, inputMessage } from '../errors';
import { navigation, type Routes } from '../navigation';
import { ELECTRIC } from '../tint';
import { travelNative } from '../../modules/travel-native';
import { dropBackground, keepBackground, pickBackground } from '../services/backgrounds';
import { ActionError, Button, Card, Chip, Field, Hero, Icon, Label, Meter, Page, Press, Segmented, T, Toggle, haptic, useTheme } from '../ui';
import { DateField, DateRangeField } from '../components/DateField';
import { ScreenHeader } from '../components/ScreenHeader';
import { BackgroundPicker, backdrop, sceneTint } from '../components/Scenes';

const PIGGY = '#E8508B';
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function statusLine(piggy: Piggy, status: ReturnType<typeof piggyStatus>) {
  if (status.reached) return 'Goal reached. Nicely done.';
  if (status.ended) return `Ended ${formatDay(piggy.end)}, ${money(status.remaining, piggy.currency)} short.`;
  if (!status.started) return `Starts ${formatDay(piggy.start)}. About ${money(status.perWeek ?? '0', piggy.currency)} a week.`;
  return `About ${money(status.perWeek ?? '0', piggy.currency)} a week to finish by ${formatDay(piggy.end)}.`;
}

// The piggybanks block inside the Everyday ledger.
export function PiggySection() {
  const model = useModelContext();
  const { s } = useTheme();
  const piggies = activePiggies(model.records);
  const today = localDate();
  if (!piggies.length) return <Card style={{ gap: 10 }}>
    <View style={[s.row, { justifyContent: 'flex-start', gap: 10 }]}><Icon name="banknote.fill" size={18} color={PIGGY} /><T style={s.subtitle}>Piggybanks</T></View>
    <T style={s.muted}>Save for a trip, a gift or a rainy day. Set a goal, a deadline and reminders.</T>
    <Button secondary title="Start a piggybank" icon="plus" onPress={() => navigation.navigate('PiggyEdit', {})} />
  </Card>;
  return <View style={{ gap: 10 }}>
    <View style={[s.row, { paddingHorizontal: 4 }]}><Label>Piggybanks</Label>
      <Press accessibilityRole="button" accessibilityLabel="New piggybank" hitSlop={10} onPress={() => { haptic('select'); navigation.navigate('PiggyEdit', {}); }}>
        <Icon name="plus.circle.fill" size={22} color={PIGGY} fallback="+" /></Press></View>
    {piggies.map(piggy => {
      const status = piggyStatus(piggy, piggyEntries(model.records, piggy).entries, today);
      return <Press key={piggy.id} scale={0.98} accessibilityRole="button"
        accessibilityLabel={`${piggy.name}: ${money(status.saved, piggy.currency)} of ${money(piggy.target, piggy.currency)}. ${statusLine(piggy, status)}`}
        onPress={() => { haptic('select'); navigation.navigate('Piggy', { id: piggy.id }); }}>
        <Hero tint={sceneTint(piggy.background) ?? PIGGY} {...backdrop(piggy.background)} style={{ gap: 8, minHeight: 132, justifyContent: 'flex-end' }}>
          <View style={s.row}><T numberOfLines={1} style={[s.subtitle, s.white, { flex: 1 }]}>{piggy.name}</T>
            {status.reached && <Icon name="checkmark.seal.fill" size={18} color="#fff" />}</View>
          <T style={[s.small, s.white]}><T style={[s.heading, s.white]}>{money(status.saved, piggy.currency)}</T>  of {money(piggy.target, piggy.currency)}</T>
          <Meter value={status.progress} color="#fff" track="rgba(255,255,255,0.28)" height={6} label={`${piggy.name} progress`} />
          <T numberOfLines={2} style={[s.small, { color: 'rgba(255,255,255,0.88)' }]}>{statusLine(piggy, status)}</T>
        </Hero>
      </Press>;
    })}
  </View>;
}

function useOpen() {
  const model = useModelContext();
  return model.everyday;
}
function Closed({ state, onClose }: { state: string; onClose: () => void }) {
  const { s } = useTheme();
  return <Page><T style={s.muted}>{state === 'checking' ? 'Checking your purchase...' : state === 'missing' ? 'This piggybank was deleted.' : 'Piggybanks are part of Everyday, a Pro feature.'}</T>
    {state === 'locked' && <Button title="Unlock Everyday" icon="sparkles" onPress={() => { onClose(); navigation.navigate('Pro', { reason: 'everyday' }); }} />}</Page>;
}

export function PiggyScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'Piggy'>) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const reduced = useReducedMotion();
  const access = useOpen();
  const [mode, setMode] = useState<'in' | 'out' | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localDate());
  const [note, setNote] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const action = useAction('storage');
  const piggy = model.records.find((r): r is Piggy => r.kind === 'piggy' && r.id === route.params.id && !r.deleted);
  if (access !== 'open' || !piggy) return <Closed state={access !== 'open' ? access : 'missing'} onClose={nav.goBack} />;
  const today = localDate();
  const { entries, unvalued } = piggyEntries(model.records, piggy);
  const status = piggyStatus(piggy, entries, today);
  let minor = '0';
  let error = '';
  try { minor = amount ? parseAmount(amount, piggy.currency) : '0'; }
  catch (e) { error = inputMessage(e, 'Enter a valid amount.'); }
  if (!error && amount && minor === '0') error = 'Enter an amount above zero.';
  if (!error && mode === 'out' && new Decimal(minor).gt(status.saved)) error = `You can take out up to ${money(status.saved, piggy.currency)}.`;
  const tint = sceneTint(piggy.background) ?? PIGGY;
  const save = () => action.run(async () => {
    const now = new Date().toISOString();
    if (mode === 'in' && piggy.counts) {
      await model.save(expenseSchema.parse({ kind: 'expense', id: randomUUID(), revision: 0, deleted: false, tripId: null, piggyId: piggy.id,
        amount: minor, currency: piggy.currency, homeAmount: minor, fee: '0', actual: true, category: 'Other', name: piggy.name, note: note.trim(), date,
        rate: { source: piggy.currency, home: piggy.currency, value: '1', provider: 'Identity', date, fetchedAt: now },
        occurredAt: now, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, source: 'manual', review: false }));
    } else {
      await model.save(depositSchema.parse({ kind: 'deposit', id: randomUUID(), revision: 0, deleted: false, piggyId: piggy.id,
        direction: mode, amount: minor, date, note: note.trim() }));
    }
    haptic(mode === 'in' && new Decimal(status.saved).add(minor).gte(piggy.target) && !status.reached ? 'success' : 'tap');
    setMode(null); setAmount(''); setNote(''); setDate(localDate());
    void model.syncNow();
  });
  return <Page>
    <ScreenHeader title={piggy.name} actions={[{ label: 'Edit piggybank', icon: 'pencil', onPress: () => navigation.navigate('PiggyEdit', { id: piggy.id }) }]} />
    <Hero tint={tint} {...backdrop(piggy.background)} style={{ gap: 10, minHeight: 210, justifyContent: 'flex-end' }}>
      <Label light>{status.reached ? 'Goal reached' : `${status.daysLeft} ${status.daysLeft === 1 ? 'day' : 'days'} left`}</Label>
      <Animated.View key={status.saved} entering={FadeIn.duration(reduced ? 150 : 220)}>
        <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(status.saved, piggy.currency)}</T>
      </Animated.View>
      <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>of {money(piggy.target, piggy.currency)} by {formatDay(piggy.end)}</T>
      <Meter value={status.progress} color="#fff" track="rgba(255,255,255,0.28)" height={8} label="Progress" />
      <T style={[s.small, s.white, { fontWeight: '600' }]}>{statusLine(piggy, status)}</T>
      {status.behind && !status.ended && <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>{money(status.behind, piggy.currency)} behind an even pace.</T>}
    </Hero>
    {piggy.counts && <T style={s.muted}>Money you add counts as Everyday spending. Taking money out doesn't change past spending.</T>}
    {!!unvalued && <T style={[s.muted, { color: c.warning }]}>{unvalued} counted {unvalued === 1 ? 'deposit is' : 'deposits are'} in another currency and not included.</T>}
    {!mode && <View style={[s.row, { gap: 10 }]}>
      <View style={{ flex: 1 }}><Button title="Add money" icon="plus" tint={tint} onPress={() => setMode('in')} /></View>
      <View style={{ flex: 1 }}><Button secondary title="Take out" icon="minus" disabled={!new Decimal(status.saved).gt(0)} onPress={() => setMode('out')} /></View>
    </View>}
    {mode && <Card style={{ gap: 12 }}>
      <T style={s.subtitle}>{mode === 'in' ? 'Add money' : 'Take money out'}</T>
      <Field label={`Amount (${piggy.currency})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus
        placeholder={major('0', piggy.currency).replace('.', separator())} />
      <DateField label="Date" value={date} maximumDate={today} onChange={setDate} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={200} />
      {!!error && <T accessibilityRole="alert" style={{ color: c.danger }}>{error}</T>}
      <Button title={mode === 'in' ? 'Add to piggybank' : 'Take out'} icon="checkmark" tint={mode === 'in' ? tint : undefined}
        disabled={!!error || !amount || date > today} loading={action.pending} onPress={save} />
      <Button secondary title="Cancel" disabled={action.pending} onPress={() => { setMode(null); setAmount(''); setNote(''); }} />
    </Card>}
    <ActionError error={action.error} />
    <Label>History</Label>
    {!entries.length && <T style={s.muted}>Nothing saved yet. The first deposit is the hardest.</T>}
    {!!entries.length && <Card style={{ gap: 0, paddingVertical: 4 }}>{entries.map((entry, i) => <View key={entry.id}>
      {i > 0 && <View style={s.separator} />}
      <Press scale={0.99} accessibilityRole="button" accessibilityLabel={`${entry.direction === 'in' ? 'Added' : 'Took out'} ${money(entry.amount, piggy.currency)} on ${formatDay(entry.date)}${entry.source === 'expense' ? ', counted as spending. Opens the expense.' : '. Tap to remove.'}`}
        onPress={() => { haptic('select'); if (entry.source === 'expense') navigation.navigate('ExpenseEdit', { id: entry.id }); else setRemoving(r => r === entry.id ? null : entry.id); }}>
        <View style={[s.row, { minHeight: 52, gap: 12 }]}>
          <Icon name={entry.direction === 'in' ? 'arrow.down.circle.fill' : 'arrow.up.circle.fill'} size={20} color={entry.direction === 'in' ? PIGGY : c.muted} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '600' }}>{entry.direction === 'in' ? 'Added' : 'Took out'}</T>
            <T numberOfLines={1} style={s.muted}>{formatDay(entry.date)}{entry.note ? ` \u00b7 ${entry.note}` : ''}{entry.source === 'expense' ? ' \u00b7 Spending' : ''}</T>
          </View>
          <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{entry.direction === 'in' ? '+' : '\u2212'}{money(entry.amount, piggy.currency)}</T>
        </View>
      </Press>
      {removing === entry.id && <View style={[s.row, { gap: 10, paddingBottom: 10 }]}>
        <View style={{ flex: 1 }}><Button destructive title="Remove entry" loading={action.pending} onPress={() => action.run(async () => {
          const record = piggyDeposits(model.records, piggy.id).find(d => d.id === entry.id);
          if (!record) throw new UserError('This entry was already removed.');
          await model.save({ ...record, deleted: true }); setRemoving(null); void model.syncNow();
        })} /></View>
        <View style={{ flex: 1 }}><Button secondary title="Keep" onPress={() => setRemoving(null)} /></View>
      </View>}
    </View>)}</Card>}
  </Page>;
}

export function PiggyEditScreen({ route, navigation: nav }: NativeStackScreenProps<Routes, 'PiggyEdit'>) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const access = useOpen();
  const existing = model.records.find((r): r is Piggy => r.kind === 'piggy' && r.id === route.params.id && !r.deleted);
  const [id] = useState(existing?.id ?? randomUUID());
  const currency = existing?.currency ?? model.preferences.home;
  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState(existing ? major(existing.target, existing.currency).replace('.', separator()) : '');
  const [start, setStart] = useState(existing?.start ?? localDate());
  const [end, setEnd] = useState(() => {
    if (existing) return existing.end;
    const later = new Date(); later.setMonth(later.getMonth() + 3);
    return localDate(later);
  });
  const [counts, setCounts] = useState(existing?.counts ?? false);
  const [background, setBackground] = useState<string | null>(existing?.background ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  const [reminder, setReminder] = useState<Reminder | null>(existing?.reminder ?? null);
  const [notifyOff, setNotifyOff] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const action = useAction('storage');
  const picking = useAction('storage');
  if (access !== 'open' || (route.params.id && !existing)) return <Closed state={access !== 'open' ? access : 'missing'} onClose={nav.goBack} />;
  let goal = '0';
  let error = '';
  try { goal = target ? parseAmount(target, currency) : '0'; }
  catch (e) { error = inputMessage(e, 'Enter a valid goal.'); }
  if (!error && target && goal === '0') error = 'Enter a goal above zero.';
  if (!error && end < start) error = 'The end date must be on or after the start date.';
  const tint = sceneTint(background) ?? PIGGY;
  const setFrequency = (frequency: 'off' | Reminder['frequency']) => setReminder(frequency === 'off' ? null
    : { frequency, hour: reminder?.hour ?? 19, minute: reminder?.minute ?? 0, weekday: reminder?.weekday ?? new Date().getDay() + 1, day: reminder?.day ?? Math.min(28, new Date().getDate()) });
  const time = new Date(2000, 0, 1, reminder?.hour ?? 19, reminder?.minute ?? 0);
  const save = () => action.run(async () => {
    const photo = picked ? await keepBackground(`piggy-${id}`, picked) : null;
    const next = piggySchema.parse({ kind: 'piggy', id, revision: existing?.revision ?? 0, deleted: false, name: name.trim(), currency, target: goal,
      start, end, counts, background: photo ?? background ?? undefined, reminder });
    await model.save(next);
    // The old photo goes only after the record no longer points at it.
    if (existing?.background && existing.background !== next.background && !existing.background.startsWith('scene:')) dropBackground(existing.background);
    if (reminder && travelNative) setNotifyOff(!await travelNative.requestNotifications().catch(() => false));
    haptic('success');
    void model.syncNow();
    nav.goBack();
    if (!existing) navigation.navigate('Piggy', { id });
  });
  const remove = () => action.run(async () => {
    if (!existing) return;
    // Counted spending stays in Everyday (detached first); deposits go with the piggybank.
    for (const expense of piggyExpenses(model.records, existing.id)) {
      const { piggyId: _, ...rest } = expense;
      await model.save(expenseSchema.parse(rest));
    }
    for (const deposit of piggyDeposits(model.records, existing.id)) await model.save({ ...deposit, deleted: true });
    await model.save({ ...existing, deleted: true });
    if (existing.background && !existing.background.startsWith('scene:')) dropBackground(existing.background);
    void model.syncNow();
    // Edit is only reachable from the piggybank's own screen, so close both.
    nav.pop(2);
  });
  const counted = existing ? piggyExpenses(model.records, existing.id).length : 0;
  return <Page>
    <ScreenHeader title={existing ? 'Edit piggybank.' : 'New piggybank.'} />
    <Hero tint={tint} {...backdrop(background, picked)} style={{ gap: 6, minHeight: 150, justifyContent: 'flex-end' }}>
      <T numberOfLines={1} style={[s.title, s.white]}>{name.trim() || 'Your piggybank'}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.88)' }]}>{goal !== '0' ? `${money(goal, currency)} by ${formatDay(end)}` : 'Set a goal and a date'}</T>
    </Hero>
    <Card style={{ gap: 12 }}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="Japan 2027, New bike, Rainy day" />
      <Field label={`Goal (${currency})`} value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
      <DateRangeField label="Saving period" value={{ start, end }} onChange={range => { setStart(range.start); setEnd(range.end); }} />
    </Card>
    <Card style={{ gap: 8 }}>
      <View style={s.row}><T style={{ flex: 1, fontWeight: '600' }}>Count as Everyday spending</T>
        <Toggle accessibilityLabel="Count deposits as Everyday spending" disabled={!!existing} value={counts} onValueChange={setCounts} /></View>
      <T style={s.muted}>{existing ? 'Chosen when the piggybank was created, so past totals stay consistent.'
        : 'On: money you add shows in your Everyday total, like a bill to yourself. Off: savings stay separate. This can\u2019t be changed later.'}</T>
    </Card>
    <Label>Background</Label>
    <BackgroundPicker value={background} preview={picked} tint={PIGGY} picking={picking.pending}
      onChange={value => { setPicked(null); setBackground(value); }}
      onPhoto={() => void picking.run(async () => { const uri = await pickBackground(); if (uri) setPicked(uri); })} />
    <ActionError error={picking.error} />
    <Label>Reminders</Label>
    <Card style={{ gap: 12 }}>
      <Segmented options={[{ value: 'off', title: 'Off' }, { value: 'daily', title: 'Daily' }, { value: 'weekly', title: 'Weekly' }, { value: 'monthly', title: 'Monthly' }]}
        value={reminder?.frequency ?? 'off'} onChange={setFrequency} />
      {reminder?.frequency === 'weekly' && <View style={s.wrap}>{weekdays.map((label, i) => <Chip key={label} title={label} selected={reminder.weekday === i + 1}
        tint={PIGGY} onPress={() => setReminder({ ...reminder, weekday: i + 1 })} />)}</View>}
      {reminder?.frequency === 'monthly' && <View style={[s.row, { gap: 12 }]}>
        <Press accessibilityRole="button" accessibilityLabel="Earlier day" disabled={reminder.day <= 1} onPress={() => setReminder({ ...reminder, day: reminder.day - 1 })}>
          <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}><Icon name="minus" size={15} fallback={'\u2212'} /></View></Press>
        <T accessible accessibilityLabel={`Day ${reminder.day} of each month`} style={[s.subtitle, { flex: 1, textAlign: 'center' }]}>Day {reminder.day} of each month</T>
        <Press accessibilityRole="button" accessibilityLabel="Later day" disabled={reminder.day >= 28} onPress={() => setReminder({ ...reminder, day: reminder.day + 1 })}>
          <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}><Icon name="plus" size={15} fallback="+" /></View></Press>
      </View>}
      {reminder && (Platform.OS === 'web' ? <T style={s.muted}>Reminders arrive on iPhone at {String(reminder.hour).padStart(2, '0')}:{String(reminder.minute).padStart(2, '0')}.</T>
        : <View style={s.row}><T style={{ flex: 1 }}>Time</T>
          <DateTimePicker value={time} mode="time" display="compact" accessibilityLabel="Reminder time"
            onChange={(_, value) => { if (value) setReminder({ ...reminder, hour: value.getHours(), minute: value.getMinutes() }); }} /></View>)}
      <T style={s.muted}>{reminder ? 'Arrives even when Pouchy is closed. Stops on the end date or once the goal is met; opening Pouchy keeps the schedule topped up.' : 'No reminders.'}</T>
      {notifyOff && <T style={[s.muted, { color: c.warning }]}>Notifications are off for Pouchy. Turn them on in iOS Settings to get reminders.</T>}
    </Card>
    {!!error && <T accessibilityRole="alert" style={{ color: c.danger }}>{error}</T>}
    <ActionError error={action.error} />
    <Button title={existing ? 'Save changes' : 'Create piggybank'} icon="checkmark" tint={tint} loading={action.pending}
      disabled={!!error || !name.trim() || goal === '0' || picking.pending} onPress={save} />
    {existing && !deleting && <Button secondary destructive title="Delete piggybank" icon="trash" disabled={action.pending} onPress={() => setDeleting(true)} />}
    {existing && deleting && <Card style={{ gap: 10 }}>
      <T>Delete {existing.name}? Its savings history and reminders are removed.{counted ? ` ${counted} ${counted === 1 ? 'deposit' : 'deposits'} already counted as Everyday spending stay in your ledger.` : ''}</T>
      <Button destructive title="Delete piggybank" loading={action.pending} onPress={remove} />
      <Button secondary title="Keep it" disabled={action.pending} onPress={() => setDeleting(false)} />
    </Card>}
  </Page>;
}
