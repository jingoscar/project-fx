import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import Decimal from 'decimal.js';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { categories, csv, money, total, tripDays, type Expense, type Trip } from '../domain';
import { useModelContext } from '../model';
import { UserError, report } from '../errors';
import { navigation, type Routes } from '../navigation';
import { shareTextFile } from '../services/export';
import { requireTravelNative, travelNative } from '../../modules/travel-native';
import { Badge, Button, Card, Group, Hero, Icon, Label, Orbit, Page, T, Title, Toggle, categorySymbols, useTheme } from '../ui';
import { ParticleShape, type ParticleShapeSpec } from '../particles';

const perks = [
  { icon: 'book.pages.fill', text: 'Full trip stories and category highlights.' },
  { icon: 'photo.on.rectangle.angled', text: 'Private, shareable keepsake cards.' },
  { icon: 'tablecells.fill', text: 'Formatted CSV history exports.' },
] as const;

export function ProScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [price, setPrice] = useState<string | null>(null);
  const focused = useIsFocused();
  const [status, setStatus] = useState('Checking App Store availability...');
  useEffect(() => {
    let active = true;
    if (!travelNative) { setStatus('Purchases are available in the PocketFX iOS build, not this browser or Expo Go.'); return; }
    travelNative.product().then(product => { if (active) { setPrice(product.price); setStatus('One-time purchase. No subscription.'); } })
      .catch(e => { const issue = report(e, 'purchase'); if (active) setStatus(issue ? 'The App Store isn\u2019t reachable right now. Try again later.' : ''); });
    return () => { active = false; };
  }, []);
  return <Page><Label>PocketFX Pro</Label><Title>More perspective.</Title>
    <Hero><T style={[s.title, s.white]}>Beyond{'\n'}the numbers.</T><ParticleShape shape={{ kind: 'text', text: 'Pro', weight: 'bold' }} height={140} paused={!focused} /></Hero>
    <Group>{perks.map(perk => <View key={perk.icon} style={s.listRow}><Badge icon={perk.icon} /><T style={{ flex: 1 }}>{perk.text}</T></View>)}</Group>
    <T style={s.subtitle}>Buy once. No subscription.</T><T style={s.muted}>{status}</T>
    {model.pro ? <Card style={s.row}><Icon name="checkmark.seal.fill" size={20} color={c.success} /><T style={{ flex: 1 }}>Pro is active on this App Store account.</T></Card> :
      <Button title={price ? `Unlock Pro - ${price}` : 'Pro currently unavailable'} icon="sparkles" disabled={!price} loading={model.busy} onPress={() => void model.attempt(async () => {
        const result = await requireTravelNative().purchase();
        if (result === 'pending') setStatus('Waiting for Apple approval. Nothing is unlocked until the purchase is verified.');
        else if (result === 'cancelled') setStatus('Purchase cancelled. Your free features are unchanged.');
        else if (result === 'purchased') { model.setPro(await requireTravelNative().entitled()); setStatus('Pro unlocked.'); }
        else throw new UserError('Apple couldn\u2019t activate Pro yet. Please try Restore purchases.');
      }, 'purchase')} />}
    <Button secondary title="Restore purchases" icon="arrow.clockwise" loading={model.busy} onPress={() => void model.attempt(async () => {
      const active = await requireTravelNative().restore(); model.setPro(active);
      setStatus(active ? 'Pro restored.' : 'No Pro purchase found for this App Store account.');
    }, 'purchase')} />
    <T style={s.muted}>Conversion, logging, all readable history, basic totals and personal-data access remain free.</T>
  </Page>;
}
export function StoryScreen({ route }: NativeStackScreenProps<Routes, 'Story'>) {
  const model = useModelContext();
  const { s } = useTheme();
  const [chapter, setChapter] = useState(0);
  const [showAmounts, setShowAmounts] = useState(false);
  const focused = useIsFocused();
  const card = useRef<View>(null);
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === route.params.tripId);
  if (!model.pro) return <Page><Title>Your trip story.</Title><T>A full recap is part of the one-time Pro upgrade. Your records remain free.</T><Button title="See Pro" icon="sparkles" onPress={() => navigation.navigate('Pro')} /></Page>;
  if (!trip) return <Page><Title>Trip unavailable.</Title></Page>;
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && r.tripId === trip.id && !r.deleted);
  const sum = total(expenses);
  const days = tripDays(trip);
  const top = expenses.filter(e => e.homeAmount !== null).sort((a, b) => new Decimal(b.homeAmount!).cmp(a.homeAmount!))[0];
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const topShare = new Decimal(sum).gt(0) ? Decimal.max(...categories.map(cat => new Decimal(total(expenses.filter(e => e.category === cat))))).div(sum).mul(100).toDecimalPlaces(0).toFixed(0) : '0';
  // One particle stage morphs between chapters: days, currency, top-category share, #1, then the PocketFX mark.
  const stage: ParticleShapeSpec = [
    { kind: 'text', text: String(days) }, { kind: 'text', text: trip.home }, { kind: 'text', text: `${topShare}%` },
    { kind: 'text', text: '#1' }, { kind: 'mark' },
  ][chapter] as ParticleShapeSpec;
  return <Page><Label>PocketFX / Trip story</Label><Title>{trip.name}</Title>
    <Hero style={{ minHeight: 410, justifyContent: 'space-between' }}>
      <View style={s.row}><Label light>{`Chapter ${chapter + 1} of 5`}</Label>
        <View style={[s.row, { gap: 5 }]}>{[0, 1, 2, 3, 4].map(n => <View key={n} style={{ width: n === chapter ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: n === chapter ? '#fff' : 'rgba(255,255,255,0.4)' }} />)}</View></View>
      <ParticleShape shape={stage} height={120} paused={!focused} />
      {chapter === 0 && <><T style={[s.title, s.white]}>{days} {days === 1 ? 'day' : 'days'}.{'\n'}All yours.</T><T style={s.white}>{expenses.length} recorded purchases.</T></>}
      {chapter === 1 && <><T style={[s.title, s.white]}>The big picture.</T><T style={[s.amount, s.white]}>{money(sum, trip.home)}</T><T style={s.white}>{money(new Decimal(sum).div(days).toDecimalPlaces(0).toFixed(0), trip.home)} per trip day.</T><T style={[s.small, s.white]}>Based on {days} elapsed/inclusive trip days. {missing} unconverted entries excluded. Totals are from your log, not your bank.</T></>}
      {chapter === 2 && <><T style={[s.title, s.white]}>Where it went.</T>{categories.map(cat => <View style={s.row} key={cat}><View style={[s.row, { gap: 8 }]}><Icon name={categorySymbols[cat]} size={14} color="#fff" /><T style={s.white}>{cat}</T></View><T style={[s.small, s.white, { fontVariant: ['tabular-nums'] }]}>{money(total(expenses.filter(e => e.category === cat)), trip.home)}</T></View>)}</>}
      {chapter === 3 && <><T style={[s.title, s.white]}>The largest{'\n'}recorded purchase.</T><T style={[s.subtitle, s.white]}>{top?.name || top?.category || 'No converted entries yet.'}</T>{top && <T style={[s.amount, s.white]}>{money(top.homeAmount!, trip.home)}</T>}</>}
      {chapter === 4 && <><T style={[s.title, s.white]}>Keep the{'\n'}perspective.</T><T style={s.white}>Share the memory. Keep the numbers private.</T></>}
    </Hero>
    <View style={s.row}><View style={{ flex: 1 }}><Button secondary title="Back" icon="chevron.left" disabled={chapter === 0} onPress={() => setChapter(n => n - 1)} /></View><View style={{ flex: 1 }}><Button title={chapter === 4 ? 'Replay' : 'Next'} icon={chapter === 4 ? 'arrow.counterclockwise' : 'chevron.right'} onPress={() => setChapter(n => (n + 1) % 5)} /></View></View>
    {chapter === 4 && <>
      <Card style={s.row}><T style={{ flex: 1 }}>Include total on share card</T><Toggle accessibilityLabel="Include total on share card" value={showAmounts} onValueChange={setShowAmounts} /></Card>
      <View ref={card} collapsable={false}><Hero style={{ minHeight: 310 }}><Label light>PocketFX</Label><T style={[s.title, s.white]}>{trip.name}</T><Orbit /><T style={s.white}>{days} trip days. {expenses.length} moments recorded.</T>{showAmounts && <T style={[s.subtitle, s.white]}>{money(sum, trip.home)}</T>}</Hero></View>
      <T style={s.muted}>Preview above. No merchant names or exact dates are shared. The trip name is included.</T>
      <Button title="Share image" icon="square.and.arrow.up" disabled={Platform.OS === 'web'} onPress={() => void model.attempt(async () => {
        if (!model.pro) throw new UserError('Pro is required.');
        const uri = await captureRef(card, { format: 'png', quality: 1 });
        try { await Sharing.shareAsync(uri, { mimeType: 'image/png' }); } finally { const file = new File(uri); if (file.exists) file.delete(); }
      })} />
      {Platform.OS === 'web' && <T style={s.muted}>Image sharing is available in the iOS app.</T>}
    </>}
    <Button secondary title="Export this trip as CSV" icon="tablecells" onPress={() => void model.attempt(async () => {
      if (!model.pro) throw new UserError('Pro is required.');
      await shareTextFile(`pocketfx-${trip.id}.csv`, csv(trip, expenses), 'text/csv');
    })} />
  </Page>;
}
