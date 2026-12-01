import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import Decimal from 'decimal.js';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { categories, csv, freeTripLimit, money, mrz, total, tripCount, tripCountries, tripDays, type Expense, type Trip } from '../domain';
import { countries } from '../data/world';
import { devPro, useModelContext } from '../model';
import { useAction } from '../useAction';
import { UserError, report } from '../errors';
import { navigation, type ProReason, type Routes } from '../navigation';
import { shareTextFile } from '../services/export';
import { requireTravelNative, travelNative } from '../../modules/travel-native';
import { ELECTRIC, alpha, tripTint } from '../tint';
import { ActionError, Badge, Button, Card, Chip, Group, Hero, Icon, Label, Meter, Orbit, Page, PendingStatus, Stat, T, Toggle, categorySymbols, enter, fonts, haptic, useTheme } from '../ui';
import { ParticleShape, type ParticleShapeSpec } from '../particles';
import { Flag } from '../components/Flag';
import { ScreenHeader } from '../components/ScreenHeader';
import type { SFSymbol } from 'expo-symbols';

const pillars: { reason: ProReason | 'widgets'; icon: SFSymbol; title: string; text: string }[] = [
  { reason: 'everyday', icon: 'house.fill', title: 'Everyday ledger', text: 'Daily spending between trips: month-by-month charts, comparisons, a budget and repeating payments.' },
  { reason: 'trips', icon: 'infinity', title: 'Unlimited trips', text: `Free includes ${freeTripLimit} trips. Pro has no limit.` },
  { reason: 'map', icon: 'globe.americas.fill', title: 'Your world map', text: 'Countries fill in as you travel, with continents and days away.' },
  { reason: 'story', icon: 'play.rectangle.fill', title: 'Trip stories', text: 'Full-screen replays and individual video or image stories to share on iOS.' },
  { reason: 'pace', icon: 'gauge.with.needle.fill', title: 'Budget pacing', text: 'A daily allowance, an honest pace check and category budgets.' },
  { reason: 'multi', icon: 'square.stack.3d.up.fill', title: 'Every price, four ways', text: 'See a price in your starred currencies at a glance.' },
  { reason: 'widgets', icon: 'lock.rectangle.stack.fill', title: 'Lock Screen and large widgets', text: 'Rate, trip spend, daily allowance and the Everyday week where you glance.' },
  { reason: 'export', icon: 'square.and.arrow.up.fill', title: 'PDF and CSV exports', text: 'A clean report or spreadsheet of any trip or your everyday spending.' },
];
const headlines: Record<ProReason | 'default', string> = {
  default: 'Beyond\nthe numbers.', trips: 'Every trip.\nNo limit.', map: 'Your world,\nfilled in.', story: 'Relive\nevery trip.',
  pace: 'Know your\ndaily pace.', multi: 'One price.\nFour currencies.', export: 'Take your\nrecords anywhere.', everyday: 'Every day,\naccounted for.',
};

export function ProScreen({ route }: NativeStackScreenProps<Routes, 'Pro'>) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const reason = route.params?.reason;
  const [price, setPrice] = useState<string | null>(null);
  const productTask = useAction('purchase');
  const purchaseTask = useAction('purchase');
  const focused = useIsFocused();
  const [status, setStatus] = useState('Checking App Store availability...');
  const used = tripCount(model.records);
  const loadProduct = () => productTask.run(async () => {
    if (!travelNative) { setStatus('Purchases are available in the Pouchy iOS build, not this browser or Expo Go.'); return; }
    setStatus('Checking App Store availability...');
    const product = await travelNative.product();
    setPrice(product.price); setStatus('One-time purchase. No subscription.');
  });
  useEffect(() => { void loadProduct(); }, []);
  if (!model.entitlementReady) return <Page><ScreenHeader title="Pro." />
    {!model.entitlementError && <PendingStatus label="Checking your purchase..." />}
    <ActionError error={model.entitlementError} />{model.entitlementError && <Button title="Retry purchase check" onPress={model.reconcilePro} />}</Page>;
  // The particles re-form from "Pro" into the Pouchy mascot the moment Pro is active: the one celebratory beat.
  const shape: ParticleShapeSpec = model.pro ? { kind: 'fireworks' } : { kind: 'text', text: 'Pro', weight: 'bold' };
  return <Page><ScreenHeader title="Pro." />
    <Hero style={{ gap: 4 }}>
      <ParticleShape shape={shape} height={150} paused={!focused} />
      <T style={[s.display, s.white]}>{model.pro ? 'You have\nPouchy Pro.' : headlines[reason ?? 'default']}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.8)', marginTop: 4 }]}>Buy once. Keep it forever. No subscription.</T>
    </Hero>
    {!model.pro && reason === 'trips' && <Card style={{ gap: 8 }}>
      <T style={{ fontWeight: '600' }}>{Math.min(used, freeTripLimit)} of {freeTripLimit} free trips used</T>
      <Meter value={(used / freeTripLimit) * 100} color={c.accent} height={6} label="Free trips used" />
      <T style={s.muted}>Your existing trips stay fully readable and editable either way.</T>
    </Card>}
    <Group>{pillars.map(p => <View key={p.reason} style={[s.listRow, { alignItems: 'flex-start' }]}>
      <Badge icon={p.icon} color={p.reason === reason ? ELECTRIC : undefined} />
      <View style={{ flex: 1, gap: 2 }}><T style={{ fontWeight: '600' }}>{p.title}</T><T style={s.muted}>{p.text}</T></View>
    </View>)}</Group>
    {productTask.pending ? <PendingStatus label="Checking App Store availability..." /> : !productTask.error && <T style={s.muted}>{status}</T>}
    <ActionError error={productTask.error ?? purchaseTask.error ?? model.entitlementError} />
    {productTask.error && <Button secondary title="Retry App Store" onPress={loadProduct} />}
    {model.pro ? <Card style={s.row}><Icon name="checkmark.seal.fill" size={20} color={c.success} /><T style={{ flex: 1 }}>{devPro ? 'Pro is unlocked for development testing. Release builds ignore this.' : 'Pro is active on this App Store account.'}</T></Card> :
      <Button title={price ? `Unlock Pro - ${price}` : productTask.pending ? 'Checking price...' : 'Pro currently unavailable'} icon="sparkles" tint={ELECTRIC} disabled={!price || purchaseTask.pending} onPress={() => purchaseTask.run(async () => {
        const result = await requireTravelNative().purchase();
        if (result === 'pending') setStatus('Waiting for Apple approval. Nothing is unlocked until the purchase is verified.');
        else if (result === 'cancelled') setStatus('Purchase cancelled. Your free features are unchanged.');
        else if (result === 'purchased') {
          const active = await requireTravelNative().entitled();
          model.setPro(active); setStatus(active ? 'Pro unlocked. Thank you.' : 'Apple is still confirming. Try Restore purchases in a moment.');
          if (active) haptic('success');
        }
        else throw new UserError('Apple couldn\u2019t activate Pro yet. Please try Restore purchases.');
      })} />}
    <Button secondary title="Restore purchases" disabled={purchaseTask.pending || !travelNative} icon="arrow.clockwise" onPress={() => purchaseTask.run(async () => {
      const active = await requireTravelNative().restore(); model.setPro(active);
      setStatus(active ? 'Pro restored.' : 'No Pro purchase found for this App Store account.');
    })} />
    <T style={s.muted}>Conversion, expense logging, {freeTripLimit} trips, all readable history, basic totals and your free data export stay free.</T>
  </Page>;
}

type Design = 'poster' | 'passport' | 'minimal';
const designs: { id: Design; title: string; icon: SFSymbol }[] = [
  { id: 'poster', title: 'Poster', icon: 'photo.fill' }, { id: 'passport', title: 'Passport', icon: 'person.text.rectangle.fill' }, { id: 'minimal', title: 'Minimal', icon: 'textformat' },
];
const monthOf = (date: string) => new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(new Date(`${date.slice(0, 7)}-15T12:00:00Z`));
const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

export function StoryScreen({ route }: NativeStackScreenProps<Routes, 'Story'>) {
  const model = useModelContext();
  const { c, s, dark } = useTheme();
  const reduced = useReducedMotion();
  const [chapter, setChapter] = useState(0);
  const [showAmounts, setShowAmounts] = useState(false);
  const [design, setDesign] = useState<Design>('poster');
  const focused = useIsFocused();
  const card = useRef<View>(null);
  const sharing = useAction();
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === route.params.tripId);
  if (!model.entitlementReady) return <Page><ScreenHeader title="Trip story." />{!model.entitlementError && <PendingStatus label="Checking your purchase..." />}<ActionError error={model.entitlementError} />{model.entitlementError && <Button title="Retry" onPress={model.reconcilePro} />}</Page>;
  if (!model.pro) return <Page><ScreenHeader title="Trip story." /><T>A full recap is part of the one-time Pro upgrade. Your records remain free.</T><Button title="See Pro" icon="sparkles" onPress={() => navigation.navigate('Pro', { reason: 'story' })} /></Page>;
  if (!trip) return <Page><ScreenHeader title="Unavailable." /><T>{'This trip was deleted or isn\u2019t on this device.'}</T></Page>;
  const tint = tripTint(trip);
  const places = tripCountries(trip);
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && r.tripId === trip.id && !r.deleted);
  const sum = total(expenses);
  const days = tripDays(trip);
  const top = expenses.filter(e => e.homeAmount !== null).sort((a, b) => new Decimal(b.homeAmount!).cmp(a.homeAmount!))[0];
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const byCategory = categories.map(cat => ({ cat, spent: total(expenses.filter(e => e.category === cat)) })).sort((a, b) => new Decimal(b.spent).cmp(a.spent));
  const topShare = new Decimal(sum).gt(0) ? new Decimal(byCategory[0].spent).div(sum).mul(100).toDecimalPlaces(0).toFixed(0) : '0';
  // One particle stage morphs between chapters: days, currency, top-category share, #1, then the Pouchy mascot.
  const stage = ([
    { kind: 'text', text: String(days) }, { kind: 'text', text: trip.home }, { kind: 'text', text: `${topShare}%` },
    { kind: 'text', text: '#1' }, { kind: 'fireworks' },
  ] as ParticleShapeSpec[])[chapter];
  const go = (next: number) => { haptic('select'); setChapter(next); };
  const passportLines = mrz({ nation: places[0] ? countries[places[0]].iso3 : 'XXX', document: trip.id.replace(/-/g, '').slice(0, 9),
    issued: `${trip.start.slice(0, 7)}-01`, expires: `${trip.end.slice(0, 7)}-01`, personal: trip.name });
  return <Page tint={tint}><ScreenHeader title={trip.name} />
    <Hero tint={tint} style={{ minHeight: 440, justifyContent: 'space-between' }}>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2, 3, 4].map(n =>
          <View key={n} style={{ flex: 1, height: 3, borderRadius: 1.5, backgroundColor: n <= chapter ? '#fff' : 'rgba(255,255,255,0.3)' }} />)}</View>
        <Label light>{`Chapter ${chapter + 1} of 5`}</Label>
      </View>
      <ParticleShape shape={stage} height={120} paused={!focused} />
      {/* Chapters are occasional and user-driven: a short rise-and-fade, replaced instantly if the user taps ahead. */}
      <Animated.View key={chapter} entering={enter(reduced)} style={{ gap: 8 }}>
        {chapter === 0 && <><T style={[s.display, s.white]}>{days} {days === 1 ? 'day' : 'days'}.{'\n'}All yours.</T><T style={s.white}>{expenses.length} recorded {expenses.length === 1 ? 'purchase' : 'purchases'}{places.length ? ` across ${places.length} ${places.length === 1 ? 'country' : 'countries'}` : ''}.</T></>}
        {chapter === 1 && <><T style={[s.title, s.white]}>The big picture.</T><T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white]}>{money(sum, trip.home)}</T><T style={s.white}>{money(new Decimal(sum).div(days).toDecimalPlaces(0).toFixed(0), trip.home)} per trip day.</T><T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>Based on {days} elapsed/inclusive trip days. {missing} unconverted entries excluded. Totals are from your log, not your bank.</T></>}
        {chapter === 2 && <><T style={[s.title, s.white]}>Where it went.</T>{byCategory.filter(x => x.spent !== '0').map(({ cat, spent }) => <View key={cat} style={{ gap: 4 }}>
          <View style={s.row}><View style={[s.row, { gap: 8 }]}><Icon name={categorySymbols[cat]} size={14} color="#fff" /><T style={s.white}>{cat}</T></View>
            <T style={[s.small, s.white, { fontVariant: ['tabular-nums'] }]}>{money(spent, trip.home)}</T></View>
          <Meter value={new Decimal(spent).div(sum).mul(100).toNumber()} color="#fff" track="rgba(255,255,255,0.2)" height={4} />
        </View>)}{sum === '0' && <T style={s.white}>No converted spending yet.</T>}</>}
        {chapter === 3 && <><T style={[s.title, s.white]}>The largest{'\n'}recorded purchase.</T><T style={[s.subtitle, s.white]}>{top?.name || top?.category || 'No converted entries yet.'}</T>{top && <T style={[s.amount, s.white]}>{money(top.homeAmount!, trip.home)}</T>}</>}
        {chapter === 4 && <><T style={[s.display, s.white]}>Keep the{'\n'}perspective.</T><T style={s.white}>Share the memory. Keep the numbers private.</T></>}
      </Animated.View>
    </Hero>
    <View style={s.row}><View style={{ flex: 1 }}><Button secondary title="Back" icon="chevron.left" disabled={chapter === 0 || sharing.pending} onPress={() => go(chapter - 1)} /></View>
      <View style={{ flex: 1 }}><Button title={chapter === 4 ? 'Replay' : 'Next'} disabled={sharing.pending} tint={tint} icon={chapter === 4 ? 'arrow.counterclockwise' : 'chevron.right'} onPress={() => go((chapter + 1) % 5)} /></View></View>
    {chapter === 4 && <>
      <Label>Share card</Label>
      <View style={s.wrap}>{designs.map(d => <Chip key={d.id} title={d.title} icon={d.icon} tint={tint} disabled={sharing.pending} selected={design === d.id} onPress={() => setDesign(d.id)} />)}</View>
      <Card style={s.row}><T style={{ flex: 1 }}>Include total on share card</T><Toggle accessibilityLabel="Include total on share card" disabled={sharing.pending} value={showAmounts} onValueChange={setShowAmounts} /></Card>
      <View ref={card} collapsable={false} style={{ padding: 4 }}>
        {design === 'poster' && <Hero tint={tint} style={{ minHeight: 320, gap: 8 }}>
          <Label light>Pouchy</Label><T style={[s.display, s.white]}>{trip.name}</T><Orbit />
          <View style={[s.row, { justifyContent: 'flex-start' }]}>{places.slice(0, 5).map(code => <Flag key={code} code={code} size={22} />)}</View>
          <T style={s.white}>{days} trip days. {expenses.length} moments recorded.</T>{showAmounts && <T style={[s.heading, s.white]}>{money(sum, trip.home)}</T>}
        </Hero>}
        {design === 'passport' && <Hero style={{ minHeight: 320, gap: 14 }}>
          <View style={s.row}><Label light>Passport / Pouchy</Label><Icon name="globe.americas.fill" size={18} color="rgba(255,255,255,0.7)" /></View>
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1, gap: 6 }}>
              <T style={[s.title, s.white, { fontSize: 26, lineHeight: 34 }]}>{trip.name}</T>
              <View style={[s.row, { justifyContent: 'flex-start' }]}>{places.slice(0, 5).map(code => <Flag key={code} code={code} size={20} />)}</View>
              <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>{days} days{showAmounts ? ` / ${money(sum, trip.home)}` : ''}</T>
            </View>
            <View style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 2, borderColor: alpha(tint, 1), alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }], backgroundColor: alpha(tint, 0.18) }}>
              <T style={{ fontFamily: fonts.bold, color: '#fff', fontSize: 20, lineHeight: 26 }}>{places[0] ? countries[places[0]].iso3 : trip.home}</T>
              <T style={{ fontFamily: fonts.medium, color: '#fff', fontSize: 9, lineHeight: 12, letterSpacing: 0.8 }}>{monthOf(trip.start).toUpperCase()}</T>
            </View>
          </View>
          <View style={{ gap: 2, marginTop: 'auto' }}>{passportLines.map(line =>
            <T key={line} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontFamily: mono, color: 'rgba(255,255,255,0.75)', fontSize: 11, lineHeight: 14 }}>{line}</T>)}</View>
        </Hero>}
        {design === 'minimal' && <View style={{ minHeight: 320, borderRadius: 26, borderCurve: 'continuous', padding: 24, gap: 6, justifyContent: 'space-between', backgroundColor: dark ? '#141416' : '#fff', boxShadow: c.depth }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: tint }} />
          <View style={{ gap: 0 }}>
            <T style={[s.display, { fontSize: 88, lineHeight: 96, letterSpacing: -4 }]}>{days}</T>
            <T style={s.heading}>{days === 1 ? 'day' : 'days'} / {trip.name}</T>
          </View>
          <View style={s.row}>
            <Stat label="purchases" value={String(expenses.length)} />
            {!!places.length && <Stat label={places.length === 1 ? 'country' : 'countries'} value={String(places.length)} />}
            {showAmounts && <Stat label="recorded" value={money(sum, trip.home, { compact: true })} />}
          </View>
          <T style={[s.label, { color: tint }]}>Pouchy</T>
        </View>}
      </View>
      <T style={s.muted}>Preview above. No merchant names or exact dates are shared. The trip name{places.length ? ' and destinations are' : ' is'} included.</T>
      <Button title="Share image" icon="square.and.arrow.up" tint={tint} disabled={sharing.pending} onPress={() => sharing.run(async () => {
        if (!model.pro) throw new UserError('Pro is required.');
        const uri = await captureRef(card, { format: 'png', quality: 1 });
        try { await Sharing.shareAsync(uri, { mimeType: 'image/png' }); } finally { const file = new File(uri); if (file.exists) file.delete(); }
      })} />
    </>}
    <ActionError error={sharing.error} />
    <Button secondary title="Export this trip as CSV" disabled={sharing.pending} icon="tablecells" onPress={() => sharing.run(async () => {
      if (!model.pro) throw new UserError('Pro is required.');
      await shareTextFile(`pouchy-${trip.id}.csv`, csv(trip, expenses), 'text/csv');
    })} />
  </Page>;
}
