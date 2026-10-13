import React, { useEffect, useRef, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Decimal from 'decimal.js';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { categories, csv, money, total, tripDays, type Expense, type Trip } from '../domain';
import { useModelContext } from '../model';
import { navigation, type Routes } from '../navigation';
import { shareTextFile } from '../services/export';
import { requireTravelNative, travelNative } from '../../modules/travel-native';
import { Button, Card, Label, Orbit, Page, T, Title, s } from '../ui';

export function ProScreen() {
  const model = useModelContext();
  const [price, setPrice] = useState<string | null>(null);
  const [status, setStatus] = useState('Checking App Store availability...');
  useEffect(() => {
    let active = true;
    if (!travelNative) { setStatus('Purchases are available in the PocketFX iOS build, not this browser or Expo Go.'); return; }
    travelNative.product().then(product => { if (active) { setPrice(product.price); setStatus('One-time purchase. No subscription.'); } })
      .catch(e => { if (active) setStatus(e instanceof Error ? e.message : 'App Store is unavailable.'); });
    return () => { active = false; };
  }, []);
  return <Page><Label>PocketFX Pro</Label><Title>More perspective.</Title>
    <Card style={s.dark}><T style={[s.title, s.white]}>Beyond{'\n'}the numbers.</T><Orbit /></Card>
    <T>Full trip stories and category highlights.</T><T>Private, shareable keepsake cards.</T><T>Formatted CSV history exports.</T>
    <T style={s.subtitle}>Buy once. No subscription.</T><T style={s.muted}>{status}</T>
    {model.pro ? <Card><T>Pro is active on this App Store account.</T></Card> :
      <Button title={price ? `Unlock Pro - ${price}` : 'Pro currently unavailable'} disabled={!price} loading={model.busy} onPress={() => void model.attempt(async () => {
        const result = await requireTravelNative().purchase();
        if (result === 'pending') setStatus('Waiting for Apple approval. Nothing is unlocked until the purchase is verified.');
        else if (result === 'cancelled') setStatus('Purchase cancelled. Your free features are unchanged.');
        else if (result === 'purchased') { model.setPro(await requireTravelNative().entitled()); setStatus('Pro unlocked.'); }
        else throw new Error('Apple could not activate Pro. Please try Restore purchases.');
      })} />}
    <Button secondary title="Restore purchases" loading={model.busy} onPress={() => void model.attempt(async () => {
      const active = await requireTravelNative().restore(); model.setPro(active);
      setStatus(active ? 'Pro restored.' : 'No Pro purchase found for this App Store account.');
    })} />
    <T style={s.muted}>Conversion, logging, all readable history, basic totals and personal-data access remain free.</T>
  </Page>;
}
export function StoryScreen({ route }: NativeStackScreenProps<Routes, 'Story'>) {
  const model = useModelContext();
  const [chapter, setChapter] = useState(0);
  const [showAmounts, setShowAmounts] = useState(false);
  const card = useRef<View>(null);
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === route.params.tripId);
  if (!model.pro) return <Page><Title>Your trip story.</Title><T>A full recap is part of the one-time Pro upgrade. Your records remain free.</T><Button title="See Pro" onPress={() => navigation.navigate('Pro')} /></Page>;
  if (!trip) return <Page><Title>Trip unavailable.</Title></Page>;
  const expenses = model.records.filter((r): r is Expense => r.kind === 'expense' && r.tripId === trip.id && !r.deleted);
  const sum = total(expenses);
  const days = tripDays(trip);
  const top = expenses.filter(e => e.homeAmount !== null).sort((a, b) => new Decimal(b.homeAmount!).cmp(a.homeAmount!))[0];
  const missing = expenses.filter(e => e.homeAmount === null).length;
  return <Page><Label>PocketFX / Trip story</Label><Title>{trip.name}</Title>
    <Card style={[s.dark, { minHeight: 410, justifyContent: 'space-between' }]}>
      <Label light>{`Chapter ${chapter + 1} of 5`}</Label>
      {chapter === 0 && <><T style={[s.title, s.white]}>{days} {days === 1 ? 'day' : 'days'}.{'\n'}All yours.</T><Orbit /><T style={s.white}>{expenses.length} recorded purchases.</T></>}
      {chapter === 1 && <><T style={[s.title, s.white]}>The big picture.</T><T style={[s.amount, s.white]}>{money(sum, trip.home)}</T><T style={s.white}>{money(new Decimal(sum).div(days).toDecimalPlaces(0).toFixed(0), trip.home)} per trip day.</T><T style={[s.small, s.white]}>Based on {days} elapsed/inclusive trip days. {missing} unconverted entries excluded. Totals are from your log, not your bank.</T></>}
      {chapter === 2 && <><T style={[s.title, s.white]}>Where it went.</T>{categories.map(c => <View style={s.row} key={c}><T style={s.white}>{c}</T><T style={[s.small, s.white]}>{money(total(expenses.filter(e => e.category === c)), trip.home)}</T></View>)}</>}
      {chapter === 3 && <><T style={[s.title, s.white]}>The largest{'\n'}recorded purchase.</T><T style={[s.subtitle, s.white]}>{top?.name || top?.category || 'No converted entries yet.'}</T>{top && <T style={[s.amount, s.white]}>{money(top.homeAmount!, trip.home)}</T>}</>}
      {chapter === 4 && <><T style={[s.title, s.white]}>Keep the{'\n'}perspective.</T><Orbit /><T style={s.white}>Share the memory. Keep the numbers private.</T></>}
    </Card>
    <View style={s.row}><View style={{ flex: 1 }}><Button secondary title="Back" disabled={chapter === 0} onPress={() => setChapter(n => n - 1)} /></View><View style={{ flex: 1 }}><Button title={chapter === 4 ? 'Replay' : 'Next'} onPress={() => setChapter(n => (n + 1) % 5)} /></View></View>
    {chapter === 4 && <>
      <View style={s.row}><T>Include total on share card</T><Switch accessibilityLabel="Include total on share card" value={showAmounts} onValueChange={setShowAmounts} /></View>
      <View ref={card} collapsable={false}><Card style={[s.dark, { minHeight: 310 }]}><Label light>PocketFX</Label><T style={[s.title, s.white]}>{trip.name}</T><Orbit /><T style={s.white}>{days} trip days. {expenses.length} moments recorded.</T>{showAmounts && <T style={[s.subtitle, s.white]}>{money(sum, trip.home)}</T>}</Card></View>
      <T style={s.muted}>Preview above. No merchant names or exact dates are shared. The trip name is included.</T>
      <Button title="Share image" disabled={Platform.OS === 'web'} onPress={() => void model.attempt(async () => {
        if (!model.pro) throw new Error('Pro is required.');
        const uri = await captureRef(card, { format: 'png', quality: 1 });
        try { await Sharing.shareAsync(uri, { mimeType: 'image/png' }); } finally { const file = new File(uri); if (file.exists) file.delete(); }
      })} />
      {Platform.OS === 'web' && <T style={s.muted}>Image sharing is available in the iOS app.</T>}
    </>}
    <Button secondary title="Export this trip as CSV" onPress={() => void model.attempt(async () => {
      if (!model.pro) throw new Error('Pro is required.');
      await shareTextFile(`pocketfx-${trip.id}.csv`, csv(trip, expenses), 'text/csv');
    })} />
  </Page>;
}
