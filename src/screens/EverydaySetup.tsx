import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Decimal from 'decimal.js';
import { categories, localDate, major, money, parseAmount, separator, type Currency, type Expense } from '../domain';
import { everydayExpenses, periodLabel, periodOf, summarize } from '../everyday';
import { useModelContext } from '../model';
import { useAction } from '../useAction';
import { inputMessage } from '../errors';
import { navigation, type Routes } from '../navigation';
import { ELECTRIC } from '../tint';
import { travelNative } from '../../modules/travel-native';
import { dropBackground, keepBackground, pickBackground } from '../services/backgrounds';
import { ActionError, Button, Chip, DarkSurface, Field, Hero, Icon, Meter, Press, Segmented, T, Toggle, categoryColors, categorySymbols, enter, fonts, haptic } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { BackgroundPicker, backdrop, sceneTint } from '../components/Scenes';

const curve = Easing.bezier(0.23, 1, 0.32, 1);
const GHOST = '#2A2B33';
// The ledger's hero settles in once, right after setup finishes; ordinary visits never replay it.
let revealPending = false;
export function takeReveal() {
  const reveal = revealPending;
  revealPending = false;
  return reveal;
}

// The Everyday card as it will appear on the ledger. `built` counts finished steps, so each answer adds its piece.
export function EverydayCard({ built, home, cycle, budget, look, preview = null, autoLog, picked }: {
  built: number; home: Currency; cycle: number; budget: string | null; look: string | null; preview?: string | null; autoLog: boolean; picked: Expense['category'][];
}) {
  const model = useModelContext();
  const reduced = useReducedMotion();
  const today = localDate();
  const period = periodOf(today, cycle);
  const summary = summarize(everydayExpenses(model.records), { home, period, cycle, today,
    preferences: { ...model.preferences.everyday, budget, budgetCurrency: budget ? home : null } });
  const dressed = built > 3;
  const reveal = enter(reduced);
  const muted = 'rgba(255,255,255,0.72)';
  return <Hero tint={dressed ? sceneTint(look) ?? ELECTRIC : GHOST} {...(dressed ? backdrop(look, preview) : {})}
    style={{ aspectRatio: 1.586, padding: 18, justifyContent: 'space-between' }}>
    {!dressed && <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 6, right: 6, bottom: 6, borderRadius: 20,
      borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.18)' }} />}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 26 }}>
      {built > 1 ? <Animated.View key={`period:${cycle}`} entering={reveal} style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ color: muted, fontSize: 13, fontWeight: '600' }}>{periodLabel(period, cycle)}</T>
      </Animated.View> : <T style={{ flex: 1, color: muted, fontSize: 13, fontWeight: '600' }}>Everyday</T>}
      {built > 4 && autoLog && <Animated.View entering={reveal} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 26,
        borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.18)' }}>
        <Icon name="wave.3.right" size={11} color="#fff" /><T style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Auto-log</T>
      </Animated.View>}
    </View>
    <View style={{ gap: 2 }}>
      <T style={{ color: muted, fontSize: 13 }}>Spent this {cycle === 1 ? 'month' : 'period'}</T>
      {built > 0 ? <Animated.View key={`amount:${home}`} entering={reveal}>
        <T adjustsFontSizeToFit numberOfLines={1} style={{ color: '#fff', fontFamily: fonts.semibold, fontSize: 34, lineHeight: 40, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>
          {money(summary.spent, home)}</T>
      </Animated.View> : <View style={{ height: 40, justifyContent: 'center' }}><View style={{ width: 120, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.14)' }} /></View>}
    </View>
    <View style={{ gap: 8, minHeight: 34, justifyContent: 'flex-end' }}>
      {built > 2 && summary.budget && <Animated.View key={`budget:${budget}`} entering={reveal} style={{ gap: 5 }}>
        <Meter value={summary.budget.used} color="#fff" track="rgba(255,255,255,0.25)" height={5} label="Budget used" />
        <T style={{ color: muted, fontSize: 12 }}>{money(summary.budget.budget, home)} budget</T>
      </Animated.View>}
      {built > 5 && !!picked.length && <Animated.View entering={reveal} style={{ flexDirection: 'row', gap: 6 }}>
        {picked.map(cat => <View key={cat} style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: categoryColors[cat] }}>
          <Icon name={categorySymbols[cat]} size={11} color="#fff" /></View>)}
      </Animated.View>}
    </View>
  </Hero>;
}

const steps = [
  { key: 'currency', label: 'Currency', title: 'Your everyday\ncurrency.', body: 'Your card totals in this currency. Purchases in other currencies are converted when you log them.' },
  { key: 'cycle', label: 'Month', title: 'When does your\nmonth begin?', body: 'Totals, comparisons and your budget start over on this day.' },
  { key: 'budget', label: 'Budget', title: 'Set a monthly\nbudget.', body: 'Optional. It sits under your total, never in place of it.' },
  { key: 'look', label: 'Look', title: 'Make it\nrecognisable.', body: 'A colour, a scene or one of your photos. You can change it any time.' },
  { key: 'autolog', label: 'Apple Pay', title: 'Log purchases\nas you tap.', body: 'Apple Pay purchases land here, or in the trip that covers the day. Pouchy never connects to your bank.' },
  { key: 'categories', label: 'Categories', title: 'What matters\nmost to you?', body: 'Your choices lead the breakdown, in the order you tap them. Optional.' },
] as const;

export function EverydaySetupScreen({ navigation: nav }: NativeStackScreenProps<Routes, 'EverydaySetup'>) {
  const model = useModelContext();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const saved = model.preferences.everyday;
  const [step, setStep] = useState(0);
  const [forward, setForward] = useState(true);
  const [done, setDone] = useState(false);
  const [home, setHome] = useState(model.preferences.home);
  const [payday, setPayday] = useState(saved.cycle !== 1);
  const [day, setDay] = useState(saved.cycle === 1 ? 25 : saved.cycle);
  const [budget, setBudget] = useState(saved.budget !== null && saved.budgetCurrency === model.preferences.home
    ? major(saved.budget, model.preferences.home).replace('.', separator()) : '');
  const [look, setLook] = useState(saved.background);
  const [photo, setPhoto] = useState<string | null>(null);
  const [autoLog, setAutoLog] = useState(model.preferences.autoLog);
  const [picked, setPicked] = useState(saved.categories);
  const finish = useAction('storage');
  const picking = useAction('storage');
  const lift = useSharedValue(1);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaving.current) clearTimeout(leaving.current); }, []);
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ scale: lift.get() }] }));
  const cycle = payday ? day : 1;
  let minor: string | null = null;
  let budgetError = '';
  try { minor = budget.trim() ? parseAmount(budget, home) : null; }
  catch (e) { budgetError = inputMessage(e, 'Enter a valid amount.'); }
  if (minor === '0') { minor = null; budgetError = 'Enter a budget above zero, or leave it empty.'; }
  // Re-running setup shows the finished card; a first run builds it one answer at a time, the current answer shown live.
  const built = saved.setup || done ? steps.length : step + 1;
  const current = steps[step];
  const last = step === steps.length - 1;
  const move = (by: number) => { haptic('select'); setForward(by > 0); setStep(n => n + by); };
  const transition = reduced ? FadeIn.duration(180) : (forward ? FadeInRight : FadeInLeft).duration(240).easing(curve);
  const complete = () => finish.run(async () => {
    const turnedOn = autoLog && !model.preferences.autoLog;
    const background = photo ? await keepBackground('everyday', photo) : look;
    await model.updatePreferences({ home, autoLog, everyday: { setup: true, cycle, budget: minor, budgetCurrency: minor ? home : null, categories: picked, background } });
    // The replaced photo goes only after preferences no longer point at it.
    if (saved.background && saved.background !== background && !saved.background.startsWith('scene:')) dropBackground(saved.background);
    if (turnedOn && travelNative) await travelNative.requestNotifications().catch(() => false);
    haptic('success');
    revealPending = !saved.setup;
    const leave = () => { nav.goBack(); if (turnedOn) navigation.navigate('AutoLog'); };
    if (reduced) { leave(); return; }
    setDone(true);
    lift.set(withSequence(withTiming(1.03, { duration: 180, easing: curve, reduceMotion: ReduceMotion.Never }),
      withSpring(1, { duration: 420, dampingRatio: 0.8, reduceMotion: ReduceMotion.Never })));
    leaving.current = setTimeout(leave, 900);
  });
  if (model.everyday !== 'open') return <DarkSurface><View style={[styles.stage, { paddingTop: insets.top + 60, paddingHorizontal: 24, gap: 16 }]}>
    <T style={styles.body}>{model.everyday === 'checking' ? 'Checking your purchase...' : 'Everyday is part of Pro.'}</T>
    {model.everyday === 'locked' && <Button title="Unlock Everyday" icon="sparkles" onPress={() => { nav.goBack(); navigation.navigate('Pro', { reason: 'everyday' }); }} />}
    <Button secondary title="Close" onPress={() => nav.goBack()} />
  </View></DarkSurface>;
  return <DarkSurface><View style={styles.stage}>
    <StatusBar style="light" />
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Press accessibilityRole="button" accessibilityLabel="Close setup" disabled={finish.pending || done} onPress={() => { haptic('select'); nav.goBack(); }}>
        <View style={styles.close}><Icon name="xmark" size={15} color="#fff" fallback={'\u00d7'} /></View>
      </Press>
      <View accessibilityRole="progressbar" accessibilityLabel={`Step ${step + 1} of ${steps.length}`} style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
        {steps.map((s, i) => <View key={s.key} style={{ flex: 1, height: 4, borderRadius: 2,
          backgroundColor: i === step ? '#fff' : i < step || done ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.16)' }} />)}
      </View>
      <View style={{ width: 44 }} />
    </View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 26 }} keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
      <Animated.View style={cardStyle}>
        <EverydayCard built={built} home={home} cycle={cycle} budget={minor} look={look} preview={photo} autoLog={autoLog} picked={picked} />
      </Animated.View>
      {done ? <Animated.View entering={FadeIn.duration(220)} style={{ gap: 8 }}>
        <T accessibilityRole="header" style={styles.title}>Everyday is ready.</T>
        <T style={styles.body}>Your card is on the ledger.</T>
      </Animated.View> : <Animated.View key={step} entering={transition} style={{ gap: 12 }}>
        <T style={styles.eyebrow}>{`Step ${step + 1} of ${steps.length} \u00b7 ${current.label}`}</T>
        <T accessibilityRole="header" style={styles.title}>{current.title}</T>
        <T style={styles.body}>{current.body}</T>
        <View style={{ gap: 12, marginTop: 6 }}>
          {current.key === 'currency' && <>
            <CurrencyPicker label="Home currency" value={home} onChange={setHome} />
            {home !== model.preferences.home && <T style={styles.note}>Also becomes the home currency for new trips. Existing trips keep theirs.</T>}
          </>}
          {current.key === 'cycle' && <>
            <Segmented options={[{ value: 'calendar', title: '1st of the month' }, { value: 'payday', title: 'Payday' }]}
              value={payday ? 'payday' : 'calendar'} onChange={v => setPayday(v === 'payday')} />
            {payday && <View style={styles.panel}>
              <Stepper label="Earlier day" icon="minus" disabled={day <= 1} onPress={() => setDay(d => Math.max(1, d - 1))} />
              <View accessible accessibilityLabel={`Day ${day} of each month`} style={{ flex: 1, alignItems: 'center' }}>
                <T style={{ color: '#fff', fontFamily: fonts.semibold, fontSize: 40, lineHeight: 46, fontVariant: ['tabular-nums'] }}>{day}</T>
                <T style={styles.note}>of each month</T></View>
              <Stepper label="Later day" icon="plus" disabled={day >= 28} onPress={() => setDay(d => Math.min(28, d + 1))} />
            </View>}
            {payday && <T style={styles.note}>The 29th to 31st aren't in every month, so the latest start is the 28th.</T>}
          </>}
          {current.key === 'budget' && <>
            <Field label={`Budget per ${payday ? 'period' : 'month'} (${home})`} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
            {budgetError ? <T accessibilityRole="alert" style={{ color: '#FF6961' }}>{budgetError}</T>
              : minor && <T style={styles.note}>{`About ${money(new Decimal(minor).div(Math.max(1, Math.round((Date.parse(periodOf(localDate(), cycle).end)
                - Date.parse(periodOf(localDate(), cycle).start)) / 86400000) + 1)).toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed(0), home)} a day.`}</T>}
          </>}
          {current.key === 'look' && <>
            <BackgroundPicker value={look} preview={photo} tint={ELECTRIC} picking={picking.pending}
              onChange={value => { setPhoto(null); setLook(value); }}
              onPhoto={() => void picking.run(async () => { const uri = await pickBackground(); if (uri) setPhoto(uri); })} />
            <ActionError error={picking.error} />
          </>}
          {current.key === 'autolog' && <>
            <View style={styles.panel}>
              <Icon name="wave.3.right" size={18} color="#fff" />
              <T style={{ flex: 1, color: '#fff', fontSize: 17, fontWeight: '600' }}>Auto-log Apple Pay</T>
              <Toggle accessibilityLabel="Auto-log Apple Pay" disabled={!travelNative} value={autoLog} onValueChange={setAutoLog} />
            </View>
            <T style={styles.note}>{!travelNative ? 'Auto-log needs the Pouchy app on iPhone.' : autoLog && !model.preferences.autoLog
              ? 'After setup, Pouchy shows the one-time Shortcut steps.' : 'You can change this any time in Settings.'}</T>
          </>}
          {current.key === 'categories' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{categories.map(cat => {
            const at = picked.indexOf(cat);
            return <Chip key={cat} title={at >= 0 ? `${at + 1}. ${cat}` : cat} icon={categorySymbols[cat]} selected={at >= 0} tint={categoryColors[cat]}
              onPress={() => setPicked(list => at >= 0 ? list.filter(x => x !== cat) : [...list, cat])} />;
          })}</View>}
        </View>
      </Animated.View>}
    </ScrollView>
    {!done && <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 12, gap: 10 }}>
      <ActionError error={finish.error} />
      {last ? <Button title="Start tracking" icon="checkmark" loading={finish.pending} disabled={picking.pending} onPress={complete} />
        : <Button title="Continue" icon="arrow.right" disabled={(current.key === 'budget' && !!budgetError) || picking.pending} onPress={() => move(1)} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {step > 0 && <View style={{ flex: 1 }}><Button secondary title="Back" icon="chevron.left" disabled={finish.pending} onPress={() => move(-1)} /></View>}
        {current.key === 'budget' && <View style={{ flex: 1 }}>
          <Button secondary title="Skip" disabled={finish.pending} onPress={() => { setBudget(''); move(1); }} /></View>}
      </View>
    </View>}
  </View></DarkSurface>;
}

function Stepper({ label, icon, disabled, onPress }: { label: string; icon: 'minus' | 'plus'; disabled: boolean; onPress: () => void }) {
  return <Press accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => { haptic('select'); onPress(); }}>
    <View style={[styles.close, { width: 48, height: 48, borderRadius: 24, opacity: disabled ? 0.35 : 1 }]}>
      <Icon name={icon} size={16} color="#fff" fallback={icon === 'minus' ? '\u2212' : '+'} /></View>
  </Press>;
}

const styles = {
  stage: { flex: 1, backgroundColor: '#0B0B0C', experimental_backgroundImage: 'linear-gradient(to bottom, #1A1A1F 0%, #0B0B0C 55%, #000000 100%)' },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  eyebrow: { color: 'rgba(255,255,255,0.6)', fontSize: 11, lineHeight: 16, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.9 },
  body: { color: 'rgba(255,255,255,0.72)', fontSize: 16, lineHeight: 22 },
  note: { color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 19 },
  panel: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14, borderRadius: 20, borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.08)' },
} as const;
