import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import type { RouteProp } from '@react-navigation/native';
import Decimal from 'decimal.js';
import { convert, digits, localDate, major, money, parseAmount, rateAge, rateSchema, separator, type Currency, type Rate } from '../domain';
import { useModelContext } from '../model';
import { inputMessage, report } from '../errors';
import { useRate } from '../hooks';
import { navigation, type Tabs } from '../navigation';
import { Button, Card, Field, Glass, Hero, Icon, Label, Page, Sheet, T, Title, haptic, useTheme } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { Flag } from '../components/Flag';
import { travelNative } from '../../modules/travel-native';

export function ConvertScreen({ route }: { route: RouteProp<Tabs, 'Convert'> }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const trip = model.records.find(r => r.kind === 'trip' && r.id === model.preferences.activeTrip && !r.deleted);
  const home = trip?.kind === 'trip' ? trip.home : model.preferences.home;
  const [source, setSource] = useState<Currency>(model.preferences.source);
  const [amount, setAmount] = useState('');
  const [manual, setManual] = useState<Rate | null>(null);
  const [details, setDetails] = useState(false);
  const [manualText, setManualText] = useState('');
  const [merchantQuote, setMerchantQuote] = useState('');
  const { rate: reference, message, refresh } = useRate(source, home);
  const rate = manual?.source === source && manual.home === home ? manual : reference;
  useEffect(() => {
    if (route.params?.source) setSource(route.params.source);
    if (route.params?.reset) setAmount('');
  }, [route.params]);
  useEffect(() => { setSource(model.preferences.source); setManual(null); }, [model.preferences.source]);
  let inputError = '';
  let minor: string | null = null;
  let converted: string | null = null;
  try {
    if (amount) {
      minor = parseAmount(amount, source);
      if (rate || source === home) converted = convert(minor, source, home, rate, model.preferences.fee);
    }
  } catch (e) { inputError = inputMessage(e, 'Enter a valid amount.'); }
  let comparison = '';
  try {
    if (merchantQuote && minor && rate) {
      const quoted = parseAmount(merchantQuote, home);
      const baseline = convert(minor, source, home, rate, '0');
      if (new Decimal(baseline).gt(0)) {
        const diff = new Decimal(quoted).sub(baseline);
        comparison = `${money(diff.abs().toFixed(0), home)} ${diff.gte(0) ? 'above' : 'below'} the reference (${diff.div(baseline).mul(100).abs().toFixed(1)}%). This is not a judgment of the item price.`;
      }
    }
  } catch { comparison = 'Enter an ungrouped, valid amount in your home currency.'; }
  useEffect(() => {
    if (!travelNative) return;
    const quote = rate ? money(convert(parseAmount('1', source), source, home, rate, '0'), home) : 'Rate needed';
    const expenses = model.records.filter(r => r.kind === 'expense' && r.tripId === trip?.id && !r.deleted);
    const total = expenses.reduce((sum, r) => sum.add(r.kind === 'expense' ? r.homeAmount ?? '0' : '0'), new Decimal(0));
    travelNative.writeWidget(JSON.stringify({
      version: 1, source, home, quote, rateDate: rate?.date ?? '', tripId: trip?.id ?? '',
      spend: model.preferences.hideSpend || !trip ? null : money(total.toFixed(0), home), updatedAt: new Date().toISOString(),
    })).catch(e => report(e, 'app'));
  }, [rate, source, home, model.records, model.preferences.hideSpend, trip?.id]);
  function changeCurrency(code: Currency) {
    setSource(code); setAmount(''); setManual(null);
    void model.attempt(() => model.updatePreferences({ source: code }));
  }
  return <Page compact>
    <T accessibilityRole="header" style={[s.title, { fontSize: 30, lineHeight: 36 }]}>Convert.</T>
    <Pressable accessibilityRole="button" onPress={() => { haptic('select'); navigation.navigate('Main', { screen: 'Trip' }); }}>
      <Glass interactive style={[s.pill, { justifyContent: 'flex-start', minHeight: 44, borderRadius: 22 }]}>
        <Icon name="suitcase.fill" size={15} color={c.accent} />
        <T numberOfLines={1} style={[s.muted, { flex: 1, color: c.ink }]}>{trip?.kind === 'trip' ? trip.name : 'No trip yet. Convert freely, save when ready.'}</T>
        <Icon name="chevron.right" size={12} color={c.muted} fallback={'\u203a'} />
      </Glass>
    </Pressable>
    <View style={[s.row, { gap: 8 }]}>
      <CurrencyPicker compact label="You see" value={source} onChange={changeCurrency} />
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.ink }}>
        <Icon name="arrow.right" size={14} color={c.inverse} fallback={'\u2192'} />
      </View>
      {trip ? <Glass style={[s.row, { flex: 1, minHeight: 60, paddingHorizontal: 14, justifyContent: 'flex-start' }]}>
        <Flag code={home} />
        <View style={{ flex: 1 }}>
          <T style={[s.muted, { fontSize: 11, lineHeight: 14 }]}>Trip home</T>
          <T accessibilityLabel={`Trip home: ${home}`} style={[s.subtitle, { fontSize: 20, lineHeight: 24, fontWeight: '700' }]}>{home}</T>
        </View>
      </Glass>
        : <CurrencyPicker compact label="Your home" value={home} onChange={code => void model.attempt(() => model.updatePreferences({ home: code }))} />}
    </View>
    <View style={{ gap: 2 }}><Label>Price on the tag</Label><TextInput accessibilityLabel="Foreign amount" testID="foreign-amount"
      value={amount} onChangeText={setAmount} placeholder="0" placeholderTextColor={c.muted}
      keyboardType="decimal-pad" showSoftInputOnFocus={false} maxLength={16}
      style={{ color: c.ink, fontSize: 52, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'], minHeight: 60, padding: 0 }} /></View>
    <Hero tone="blue" style={{ padding: 16, gap: 2 }}>
      <Label light>{`In ${home}`}</Label>
      <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, s.white, { fontSize: 34, lineHeight: 42 }]}>{converted ? money(converted, home) : amount && !inputError ? 'Rate needed' : money('0', home)}</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>{source === home ? 'Same currency. No FX fee.' : `${model.preferences.fee === '0' ? 'Estimated, before fees' : `Includes ${model.preferences.fee}% fee estimate`}`}</T>
    </Hero>
    {inputError ? <T accessibilityRole="alert" style={[s.small, { color: c.danger }]}>{inputError}</T> : null}
    <Pressable accessibilityRole="button" onPress={() => { haptic('select'); setDetails(true); }} style={[s.row, { minHeight: 44 }]}>
      <View style={{ flex: 1 }}>
        <T style={[s.small, { color: c.muted }]}>{rate ? `${rate.provider} reference: ${rate.date}${rateAge(rate) > 3 ? ' (older rate)' : ''}` : message}</T>
        <T style={[s.small, { color: c.accent, fontWeight: '600' }]}>Rate, fee &amp; quoted-conversion details</T>
      </View>
      <Icon name="slider.horizontal.3" size={18} color={c.accent} />
    </Pressable>
    <View style={{ gap: 8 }}>
      {['123', '456', '789', `${separator()}0\u232b`].map(row => <View key={row} style={[s.row, { gap: 8 }]}>
        {[...row].map(key => {
          const erase = key === '\u232b';
          const disabled = key === separator() && digits(source) === 0;
          return <Pressable key={key} accessibilityRole="button" accessibilityLabel={erase ? 'Delete last digit' : key} disabled={disabled}
            style={({ pressed }) => ({ flex: 1, opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}
            onPress={() => { haptic('select'); setAmount(current => erase ? current.slice(0, -1) : key === separator() ? current.includes(key) ? current : `${current || '0'}${key}` : current.length >= 15 ? current : current === '0' ? key : current + key); }}>
            <Glass interactive style={{ minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }}>
              {erase ? <Icon name="delete.left" size={22} fallback={'\u232b'} /> : <T style={{ fontSize: 26, lineHeight: 32, fontWeight: '500' }}>{key}</T>}
            </Glass>
          </Pressable>;
        })}
      </View>)}
    </View>
    <Button title="Save expense" icon="plus" disabled={!minor || minor === '0'} onPress={() => {
      if (minor) navigation.navigate('ExpenseEdit', { amount: minor, currency: source, rate });
    }} />
    <Sheet visible={details} onClose={() => setDetails(false)}><Page>
      <Title>A reference.{'\n'}Not a promise.</Title>
      <T style={s.muted}>{manual ? 'You are using a manually entered rate.' : message}</T>
      <Hero style={{ gap: 4 }}>
        {rate ? <>
          <Label light>{rate.provider}</Label>
          <T adjustsFontSizeToFit numberOfLines={2} style={[s.amount, s.white, { fontSize: 28, lineHeight: 34 }]}>{`1 ${source} = ${rate.value} ${home}`}</T>
          <T style={[s.small, s.white]}>{`Observation: ${rate.date}\nChecked: ${new Date(rate.fetchedAt).toLocaleString()}`}</T>
        </> : <T style={[s.subtitle, s.white]}>No saved rate for this pair.</T>}
      </Hero>
      <T style={s.muted}>Card issuers and cash counters can differ. This app cannot determine whether a product is fairly priced or a merchant is honest.</T>
      <Card>
        <Field label={`Manual rate: ${home} per 1 ${source}`} value={manualText} onChangeText={setManualText} keyboardType="decimal-pad" />
        <Button title="Use manual rate" icon="pencil" onPress={() => void model.attempt(async () => {
          setManual(rateSchema.parse({ source, home, value: manualText.replace(separator(), '.'), provider: 'Manual', date: localDate(), fetchedAt: new Date().toISOString() }));
          setDetails(false);
        })} />
        {manual && <Button secondary title="Return to provider rate" onPress={() => { setManual(null); refresh(); }} />}
        <Button secondary icon="arrow.clockwise" title="Refresh daily reference" onPress={refresh} />
      </Card>
      <Card>
        <Field label="Fee estimate, 0 to 25 percent" value={model.preferences.fee} keyboardType="decimal-pad" onChangeText={fee => {
          if (/^\d{1,2}(\.\d{0,2})?$/.test(fee) && Number(fee) <= 25) void model.attempt(() => model.updatePreferences({ fee }));
          else if (!fee) void model.attempt(() => model.updatePreferences({ fee: '0' }));
        }} />
      </Card>
      <Card>
        <Field label={`Merchant's quoted ${home} total (optional)`} value={merchantQuote} onChangeText={setMerchantQuote} keyboardType="decimal-pad" />
        {comparison ? <T style={s.muted}>{comparison}</T> : <T style={s.muted}>Enter a foreign amount first to compare a merchant's home-currency quote.</T>}
      </Card>
      <Button title="Done" onPress={() => setDetails(false)} />
      {model.error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{model.error.message}</T> : null}
    </Page></Sheet>
  </Page>;
}
