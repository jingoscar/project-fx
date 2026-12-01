import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Animated, { Easing, FadeIn, FadeInRight, FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Decimal from 'decimal.js';
import { formatDay, localDate, money, type Currency, type Expense } from '../domain';
import { everydayExpenses, periodLabel, periodOf, repeating, shiftPeriod, summarize } from '../everyday';
import { possibleDuplicate } from '../autolog';
import { useModelContext } from '../model';
import { useAction } from '../useAction';
import { navigation, type Routes } from '../navigation';
import { ELECTRIC, alpha } from '../tint';
import { ActionError, Badge, Button, Card, Chip, EASE_OUT, Field, Group, Hero, Icon, Label, Meter, Page, PendingStatus, Press, T,
  categoryColors, categorySymbols, haptic, useTheme } from '../ui';
import { ExpenseRow } from '../components/ExpenseRow';
import { BackgroundPicker, backdrop, sceneTint } from '../components/Scenes';
import { PiggySection } from './Piggy';
import { EverydayCard, takeReveal } from './EverydaySetup';
import { dropBackground, keepBackground, pickBackground } from '../services/backgrounds';

const curve = Easing.bezier(0.23, 1, 0.32, 1);
const easeOut = { duration: 160, easing: curve, reduceMotion: ReduceMotion.Never } as const;
const springBack = { duration: 380, dampingRatio: 1, reduceMotion: ReduceMotion.Never } as const;
const CHART = 76;

export function EverydayLedger() {
  const model = useModelContext();
  if (model.everyday === 'checking') return <PendingStatus label="Checking your purchase..." />;
  if (model.everyday === 'locked') return <EverydayLocked />;
  if (!model.preferences.everyday.setup) return <EverydayWelcome />;
  return <EverydayOpen />;
}

// Decorative preview bars for the paywall; never real data.
const sample = [0.35, 0.6, 0.25, 0.8, 0.45, 0.15, 0.95, 0.5, 0.3, 0.7, 0.4, 0.55];
function EverydayLocked() {
  const { s } = useTheme();
  return <>
    <Hero tint={ELECTRIC} style={{ gap: 14 }}>
      <View style={[s.row, { justifyContent: 'flex-start' }]}><Label light>Everyday</Label><View style={{ flex: 1 }} /><Icon name="lock.fill" size={14} color="#fff" /></View>
      <T style={[s.display, s.white]}>Every day,{'\n'}accounted for.</T>
      <View accessibilityElementsHidden style={{ flexDirection: 'row', alignItems: 'flex-end', height: 56, gap: 4 }}>
        {sample.map((h, i) => <View key={i} style={{ flex: 1, height: 56 * h, borderRadius: 3, backgroundColor: `rgba(255,255,255,${i === 6 ? 1 : 0.45})` }} />)}
      </View>
      <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>Month-by-month spending between trips, a daily chart, how you compare with last month, a budget and repeating payments.</T>
    </Hero>
    <Button title="Unlock Everyday" icon="sparkles" tint={ELECTRIC} onPress={() => navigation.navigate('Pro', { reason: 'everyday' })} />
  </>;
}

function EverydayWelcome() {
  const model = useModelContext();
  const { s } = useTheme();
  const reduced = useReducedMotion();
  return <Animated.View entering={reduced ? FadeIn.duration(200) : FadeInRight.duration(260).easing(curve)} style={{ gap: 14 }}>
    <EverydayCard built={0} home={model.preferences.home} cycle={1} budget={null} look={null} autoLog={false} picked={[]} />
    <T style={s.display}>Make Everyday{'\n'}yours.</T>
    <T style={s.muted}>Six quick answers build your card: currency, when your month begins, an optional budget, its look, Apple Pay and the categories you watch.</T>
    <Button title="Set up Everyday" icon="arrow.right" tint={ELECTRIC} onPress={() => navigation.navigate('EverydaySetup')} />
  </Animated.View>;
}

function EverydayOpen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const reduced = useReducedMotion();
  const settings = model.preferences.everyday;
  const home = model.preferences.home;
  const cycle = settings.cycle;
  const today = localDate();
  const all = everydayExpenses(model.records);
  // Settles in once after setup; everyday visits open instantly.
  const [reveal] = useState(takeReveal);
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState<string | null>(null);
  const [category, setCategory] = useState<Expense['category'] | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [search, setSearch] = useState('');
  const current = periodOf(today, cycle);
  const period = shiftPeriod(current, offset, cycle);
  const earliest = all.reduce((min, e) => e.date < min ? e.date : min, today);
  const canBack = period.start > periodOf(earliest, cycle).start;
  const canForward = offset < 0;
  const summary = summarize(all, { home, period, cycle, today, preferences: settings });
  const noun = cycle === 1 ? 'month' : 'period';
  const valuedIn = (e: Expense) => e.rate?.home ?? home;
  const review = all.filter(e => e.review);
  const upcoming = offset === 0 ? repeating(all, home).filter(r => r.due <= period.end) : [];

  // Swipe between periods: content tracks the finger, a flick or a long drag commits, and the next period enters from the far side.
  const x = useSharedValue(0);
  const width = useSharedValue(320);
  const entering = useRef(0);
  const go = (by: number) => {
    entering.current = by;
    setOffset(o => o + by); setDay(null); setCategory(null); haptic('select');
  };
  useEffect(() => {
    if (!entering.current) return;
    if (!reduced) { x.set(entering.current * width.get() * 0.35); x.set(withSpring(0, springBack)); }
    entering.current = 0;
  }, [offset]);
  const step = (by: number) => {
    if (by < 0 ? !canBack : !canForward) return;
    if (reduced) { go(by); return; }
    x.set(withTiming(-by * width.get() * 0.5, easeOut, done => { if (done) scheduleOnRN(go, by); }));
  };
  const swipe = Gesture.Pan().activeOffsetX([-12, 12]).failOffsetY([-10, 10]).maxPointers(1)
    .onUpdate(e => {
      'worklet';
      const allowed = e.translationX > 0 ? canBack : canForward;
      // Rubber-band where there's no neighbouring period.
      x.set(allowed ? e.translationX : e.translationX / (1 + Math.abs(e.translationX) / 60));
    })
    .onEnd(e => {
      'worklet';
      const by = e.translationX > 0 ? -1 : 1;
      const allowed = by < 0 ? canBack : canForward;
      if (allowed && (Math.abs(e.translationX) > 80 || Math.abs(e.velocityX) > 550) && Math.sign(e.velocityX || e.translationX) === -by) {
        if (reduced) { x.set(0); scheduleOnRN(go, by); return; }
        x.set(withTiming(-by * width.get() * 0.5, easeOut, done => { if (done) scheduleOnRN(go, by); }));
      } else x.set(withSpring(0, { ...springBack, velocity: e.velocityX }));
    });
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
    opacity: 1 - Math.min(1, Math.abs(x.get()) / (width.get() * 0.6)) * 0.85,
  }));

  const source = reviewing ? review : summary.expenses;
  const shown = source.filter(e => (!day || e.date === day) && (!category || e.category === category)
    && `${e.name} ${e.category} ${e.currency}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt));
  const byDay = shown.reduce<{ date: string; items: Expense[] }[]>((groups, e) => {
    const last = groups[groups.length - 1];
    if (last?.date === e.date) last.items.push(e); else groups.push({ date: e.date, items: [e] });
    return groups;
  }, []);
  const filtered = !!day || !!category || reviewing;
  const delta = summary.compare ? new Decimal(summary.compare.delta) : null;
  const finished = period.end < today;

  return <>
    <Animated.View entering={reveal ? (reduced ? FadeIn.duration(220) : FadeInUp.duration(420).easing(curve).withInitialValues({ opacity: 0, transform: [{ translateY: -14 }] })) : undefined}>
    <Hero tint={sceneTint(settings.background) ?? ELECTRIC} {...backdrop(settings.background)} style={{ gap: 14, paddingBottom: 18 }}>
      <View style={s.row}>
        <PeriodArrow icon="chevron.left" label={`Previous ${noun}`} disabled={!canBack} onPress={() => step(-1)} />
        <T accessibilityRole="header" numberOfLines={1} style={[s.subtitle, s.white, { flex: 1, textAlign: 'center' }]}>{periodLabel(period, cycle)}</T>
        <PeriodArrow icon="chevron.right" label={`Next ${noun}`} disabled={!canForward} onPress={() => step(1)} />
      </View>
      <GestureDetector gesture={swipe}>
        <Animated.View style={[{ gap: 14 }, slide]} onLayout={e => width.set(e.nativeEvent.layout.width)}>
          <View style={{ gap: 2 }}>
            <Label light>{offset === 0 ? `Spent this ${noun}` : 'Spent'}</Label>
            <Animated.View key={`${period.start}:${summary.spent}`} entering={reduced ? FadeIn.duration(180) : FadeIn.duration(220).easing(curve)}>
              <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(summary.spent, home)}</T>
            </Animated.View>
            <T style={[s.small, { color: 'rgba(255,255,255,0.82)' }]}>
              {summary.expenses.length} {summary.expenses.length === 1 ? 'purchase' : 'purchases'} · {money(summary.perDay, home)} a day
            </T>
          </View>
          {delta && <View style={[s.row, { justifyContent: 'flex-start', gap: 6 }]}>
            <Icon name={delta.isZero() ? 'equal' : delta.lt(0) ? 'arrow.down.right' : 'arrow.up.right'} size={13} color="#fff" />
            <T style={[s.small, s.white, { flex: 1, fontWeight: '600' }]}>{delta.isZero() ? `Same as ${finished ? `last ${noun}` : `this point last ${noun}`}`
              : `${money(delta.abs().toFixed(0), home)} ${delta.lt(0) ? 'less' : 'more'} than ${finished ? `last ${noun}` : `this point last ${noun}`}`}</T>
          </View>}
          {summary.budget && <View style={{ gap: 6 }}>
            <Meter value={summary.budget.used} color="#fff" track="rgba(255,255,255,0.25)" height={6} label="Budget used" />
            <T style={[s.small, { color: 'rgba(255,255,255,0.88)' }]}>{new Decimal(summary.budget.left).gte(0)
              ? `${money(summary.budget.left, home)} left of ${money(summary.budget.budget, home)}`
              : `${money(new Decimal(summary.budget.left).abs().toFixed(0), home)} over the ${money(summary.budget.budget, home)} budget`}</T>
          </View>}
          <DayChart days={summary.days} selected={day} home={home} onSelect={next => { setDay(next); setReviewing(false); }} />
        </Animated.View>
      </GestureDetector>
    </Hero>
    </Animated.View>
    {!!summary.missing && <T accessibilityRole="alert" style={[s.muted, { color: c.danger }]}>{summary.missing} unconverted {summary.missing === 1 ? 'purchase is' : 'purchases are'} left out of this total. Open {summary.missing === 1 ? 'it' : 'them'} to add a rate.</T>}
    {!!summary.elsewhere && <T style={s.muted}>{summary.elsewhere} {summary.elsewhere === 1 ? 'purchase was' : 'purchases were'} valued in another home currency and {summary.elsewhere === 1 ? 'is' : 'are'} listed but not totalled.</T>}
    <Button title="Add expense" icon="plus" onPress={() => navigation.navigate('ExpenseEdit', { currency: home })} />
    {!!review.length && <Press accessibilityRole="button" accessibilityState={{ selected: reviewing }}
      accessibilityLabel={reviewing ? 'Show all purchases' : `${review.length === 1 ? '1 purchase' : `${review.length} purchases`} to check`} onPress={() => { haptic('select'); setReviewing(r => !r); setDay(null); setCategory(null); }}>
      <Card style={[s.row, reviewing && { backgroundColor: alpha(c.accent, 0.12) }]}>
        <Badge icon="wave.3.right" color={c.accent} />
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontWeight: '600' }}>{review.length === 1 ? '1 purchase to check' : `${review.length} purchases to check`}</T>
          <T style={s.muted}>{reviewing ? 'Showing them below. Tap to see everything again.' : 'Logged from Apple Pay. A quick look keeps totals honest.'}</T>
        </View>
        <Icon name={reviewing ? 'xmark' : 'chevron.right'} size={13} color={c.muted} fallback={reviewing ? '\u00d7' : '\u203a'} />
      </Card>
    </Press>}
    <PiggySection />
    {!!summary.spread.length && <Breakdown spread={summary.spread} spent={summary.spent} home={home} selected={category}
      onSelect={next => { setCategory(next); setReviewing(false); }} />}
    {!!upcoming.length && <Card style={{ gap: 12 }}>
      <View style={s.row}><Label>Coming up</Label>
        <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{money(upcoming.reduce((sum, r) => r.amount && r.home === home ? sum.add(r.amount) : sum, new Decimal(0)).toFixed(0), home)}</T></View>
      {upcoming.map(r => <Press key={r.key} scale={0.98} accessibilityRole="button" accessibilityLabel={`${r.name}, ${r.due <= today ? 'expected' : 'due'} ${formatDay(r.due)}. Open to stop repeating.`}
        onPress={() => { haptic('select'); navigation.navigate('ExpenseEdit', { id: r.id }); }}>
        <View style={[s.row, { gap: 12 }]}>
          <Icon name={categorySymbols[r.category]} size={15} color={categoryColors[r.category]} />
          <View style={{ flex: 1 }}><T numberOfLines={1} style={{ fontWeight: '600' }}>{r.name}</T>
            <T style={[s.muted, r.due < today && { color: c.warning }]}>{r.due < today ? `Expected ${formatDay(r.due)}` : r.due === today ? 'Due today' : `Due ${formatDay(r.due)}`}</T></View>
          <T style={{ fontVariant: ['tabular-nums'] }}>{r.amount ? money(r.amount, r.home) : 'Unconverted'}</T>
        </View>
      </Press>)}
    </Card>}
    {filtered && <View style={[s.row, { justifyContent: 'flex-start', flexWrap: 'wrap', gap: 8 }]}>
      {reviewing && <Chip title="To check" icon="xmark" selected tint={c.accent} onPress={() => setReviewing(false)} />}
      {day && <Chip title={formatDay(day)} icon="xmark" selected tint={ELECTRIC} onPress={() => setDay(null)} />}
      {category && <Chip title={category} icon="xmark" selected tint={categoryColors[category]} onPress={() => setCategory(null)} />}
    </View>}
    {!!source.length && <Field label="Find an expense" value={search} onChangeText={setSearch} placeholder="Search" />}
    {!all.length && <T style={s.muted}>Groceries, coffee, the commute. Spending outside your trips lives here.</T>}
    {!!all.length && !shown.length && <T style={s.muted}>{search.trim() || filtered ? 'Nothing matches. Clear a filter to see more.' : `No purchases this ${noun} yet.`}</T>}
    {byDay.map(group => <View key={group.date} style={{ gap: 8 }}>
      <View style={[s.row, { paddingHorizontal: 4 }]}><Label>{formatDay(group.date)}</Label>
        <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{money(group.items.filter(e => valuedIn(e) === home).reduce((sum, e) => sum.add(e.homeAmount ?? 0), new Decimal(0)).toFixed(0), home)}</T></View>
      <Group>{group.items.map(e => <ExpenseRow key={e.id} expense={e} home={valuedIn(e)} duplicate={possibleDuplicate(e, model.records)} />)}</Group>
    </View>)}
  </>;
}

function PeriodArrow({ icon, label, disabled, onPress }: { icon: 'chevron.left' | 'chevron.right'; label: string; disabled: boolean; onPress: () => void }) {
  return <Press accessibilityRole="button" accessibilityLabel={label} disabled={disabled} hitSlop={6} onPress={onPress}>
    <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)', opacity: disabled ? 0.35 : 1 }}>
      <Icon name={icon} size={15} color="#fff" fallback={icon === 'chevron.left' ? '\u2039' : '\u203a'} />
    </View>
  </Press>;
}

// One bar per day. Heights transition between periods; today is solid, a picked day is solid and the rest step back.
function DayChart({ days, selected, home, onSelect }: { days: ReturnType<typeof summarize>['days']; selected: string | null; home: Currency; onSelect: (day: string | null) => void }) {
  const { s } = useTheme();
  const [chartWidth, setChartWidth] = useState(0);
  const max = Math.max(1, ...days.map(d => Number(d.spent)));
  const past = days.filter(d => !d.future);
  const at = selected ? past.findIndex(d => d.date === selected) : -1;
  const today = past.at(-1)?.date;
  const describe = (d: (typeof days)[number]) => `${formatDay(d.date)}: ${money(d.spent, home)}`;
  const move = (by: number) => {
    const next = past[Math.max(0, Math.min(past.length - 1, (at < 0 ? past.length : at) + by))];
    if (next) { haptic('select'); onSelect(next.date); }
  };
  return <View style={{ gap: 6 }}>
    <Pressable accessible accessibilityRole="adjustable" accessibilityLabel="Daily spending"
      accessibilityValue={{ text: at >= 0 ? describe(past[at]) : 'Swipe up or down to pick a day' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      onLayout={e => setChartWidth(e.nativeEvent.layout.width)}
      onPress={e => {
        const d = days[Math.min(days.length - 1, Math.max(0, Math.floor(e.nativeEvent.locationX / Math.max(1, chartWidth) * days.length)))];
        if (!d || d.future) return;
        haptic('select');
        onSelect(d.date === selected ? null : d.date);
      }}
      style={{ height: CHART, flexDirection: 'row', gap: days.length > 20 ? 2 : 4 }}>
      {days.map(d => {
        const value = Number(d.spent);
        const height = d.future ? 2 : value > 0 ? Math.max(4, CHART * value / max) : 2;
        const strong = selected ? d.date === selected : d.date === today;
        return <View key={d.date} style={{ flex: 1, height: CHART }}>
          <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, borderRadius: 2,
            backgroundColor: d.future ? 'rgba(255,255,255,0.18)' : strong ? '#fff' : selected ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.6)',
            transitionProperty: 'height', transitionDuration: 320, transitionTimingFunction: EASE_OUT }} />
        </View>;
      })}
    </Pressable>
    <View style={s.row}>
      <T style={[s.small, { color: 'rgba(255,255,255,0.7)' }]}>{formatDay(days[0].date)}</T>
      <T style={[s.small, s.white, { fontWeight: '600' }]}>{selected ? describe(days.find(d => d.date === selected) ?? days[0]) : 'Tap a day'}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.7)' }]}>{formatDay(days[days.length - 1].date)}</T>
    </View>
  </View>;
}

function Breakdown({ spread, spent, home, selected, onSelect }: { spread: ReturnType<typeof summarize>['spread']; spent: string; home: Currency;
  selected: Expense['category'] | null; onSelect: (category: Expense['category'] | null) => void }) {
  const { c, s } = useTheme();
  return <Card style={{ gap: 12 }}>
    <Label>Where it went</Label>
    <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 }}>
      {spread.map(({ category, spent: part }) => <View key={category} style={{ flex: new Decimal(part).toNumber(), backgroundColor: categoryColors[category],
        opacity: selected && selected !== category ? 0.25 : 1 }} />)}
    </View>
    {spread.map(({ category, spent: part }) => {
      const on = selected === category;
      return <Press key={category} scale={0.98} accessibilityRole="button" accessibilityState={{ selected: on }}
        accessibilityLabel={`${category}, ${money(part, home)}. ${on ? 'Showing only these. Tap to show all.' : 'Tap to show only these.'}`}
        onPress={() => { haptic('select'); onSelect(on ? null : category); }}>
        <View style={[s.row, { minHeight: 40, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: 12,
          backgroundColor: on ? alpha(categoryColors[category], 0.16) : 'transparent', opacity: selected && !on ? 0.5 : 1 }]}>
          <Icon name={categorySymbols[category]} size={14} color={categoryColors[category]} />
          <T style={{ flex: 1, fontWeight: on ? '600' : '400' }}>{category}</T>
          <T style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{new Decimal(part).div(spent).mul(100).toFixed(0)}%</T>
          <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'], minWidth: 96, textAlign: 'right', color: c.ink }}>{money(part, home)}</T>
        </View>
      </Press>;
    })}
  </Card>;
}

export { EverydaySetupScreen } from './EverydaySetup';

export function EverydayBackgroundScreen({ navigation: nav }: NativeStackScreenProps<Routes, 'EverydayBackground'>) {
  const model = useModelContext();
  const { s } = useTheme();
  const settings = model.preferences.everyday;
  const [value, setValue] = useState(settings.background);
  const [picked, setPicked] = useState<string | null>(null);
  const action = useAction('storage');
  const picking = useAction('storage');
  if (model.everyday !== 'open') return <Page><T style={s.muted}>{model.everyday === 'checking' ? 'Checking your purchase...' : 'Everyday is part of Pro.'}</T></Page>;
  const home = model.preferences.home;
  const today = localDate();
  const summary = summarize(everydayExpenses(model.records), { home, period: periodOf(today, settings.cycle), cycle: settings.cycle, today, preferences: settings });
  return <Page>
    <Hero tint={sceneTint(value) ?? ELECTRIC} {...backdrop(value, picked)} style={{ gap: 4, minHeight: 170, justifyContent: 'flex-end' }}>
      <Label light>{periodLabel(periodOf(today, settings.cycle), settings.cycle)}</Label>
      <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(summary.spent, home)}</T>
    </Hero>
    <BackgroundPicker value={value} preview={picked} tint={ELECTRIC} picking={picking.pending}
      onChange={next => { setPicked(null); setValue(next); }}
      onPhoto={() => void picking.run(async () => { const uri = await pickBackground(); if (uri) setPicked(uri); })} />
    <T style={s.muted}>Photos stay on this device. Colours and scenes look sharp at any size.</T>
    <ActionError error={picking.error ?? action.error} />
    <Button title="Use this background" icon="checkmark" tint={sceneTint(value) ?? ELECTRIC} loading={action.pending} disabled={picking.pending} onPress={() => action.run(async () => {
      const next = picked ? await keepBackground('everyday', picked) : value;
      await model.updatePreferences({ everyday: { ...settings, background: next } });
      // The old photo goes only after preferences no longer point at it.
      if (settings.background && settings.background !== next && !settings.background.startsWith('scene:')) dropBackground(settings.background);
      haptic('success');
      nav.goBack();
    })} />
  </Page>;
}
