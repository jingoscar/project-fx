import React, { useEffect, useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import Decimal from 'decimal.js';
import { convert, digits, localDate, major, money, parseAmount, rateAge, rateSchema, separator, type Currency, type Rate } from '../domain';
import { useModelContext } from '../model';
import { useRate } from '../hooks';
import { navigation, type Tabs } from '../navigation';
import { Button, Card, Field, Label, Page, T, Title, colors, s } from '../ui';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { travelNative } from '../../modules/travel-native';

export function ConvertScreen({ route }: BottomTabScreenProps<Tabs, 'Convert'>) {
  const model = useModelContext();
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
  } catch (e) { inputError = e instanceof Error ? e.message : 'Invalid amount.'; }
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
    })).catch(e => model.setError(e instanceof Error ? e.message : 'Widget update failed.'));
  }, [rate, source, home, model.records, model.preferences.hideSpend, trip?.id]);
  function changeCurrency(code: Currency) {
    setSource(code); setAmount(''); setManual(null);
    void model.attempt(() => model.updatePreferences({ source: code }));
  }
  return <Page compact>
    <T accessibilityRole="header" style={[s.title, { fontSize: 28, lineHeight: 36 }]}>Convert.</T>
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Main', { screen: 'Trip' })}>
      <Card style={{ padding: 10, minHeight: 44 }}><T style={s.small}>{trip?.kind === 'trip' ? trip.name : 'No trip yet. Convert freely, save when ready.'}</T></Card>
    </Pressable>
    <View style={s.row}>
      <CurrencyPicker compact label="You see" value={source} onChange={changeCurrency} />
      <T>{'\u2192'}</T>
      {trip ? <Card style={{ flex: 1, padding: 8, minHeight: 44 }}><T accessibilityLabel={`Trip home: ${home}`} style={s.subtitle}>{home}</T></Card>
        : <CurrencyPicker compact label="Your home" value={home} onChange={code => void model.attempt(() => model.updatePreferences({ home: code }))} />}
    </View>
    <View><Label>Price on the tag</Label><TextInput accessibilityLabel="Foreign amount" testID="foreign-amount"
      value={amount} onChangeText={setAmount} placeholder="0" placeholderTextColor="#aaa"
      keyboardType="decimal-pad" showSoftInputOnFocus={false} maxLength={16}
      style={[s.amount, { fontSize: 44, minHeight: 50, padding: 0 }]} /></View>
    <Card style={[s.dark, { padding: 12, gap: 2 }]}><Label light>{`In ${home}`}</Label><T style={[s.amount, s.white, { fontSize: 32, lineHeight: 44 }]}>{converted ? money(converted, home) : amount && !inputError ? 'Rate needed' : money('0', home)}</T>
      <T style={[s.small, { color: '#c8c8d0' }]}>{source === home ? 'Same currency. No FX fee.' : `${model.preferences.fee === '0' ? 'Estimated, before fees' : `Includes ${model.preferences.fee}% fee estimate`}`}</T></Card>
    {inputError ? <T accessibilityRole="alert" style={s.small}>{inputError}</T> : null}
    <Pressable accessibilityRole="button" onPress={() => setDetails(true)} style={{ minHeight: 44 }}>
      <T style={s.small}>{rate ? `${rate.provider} reference: ${rate.date}${rateAge(rate) > 3 ? ' (older rate)' : ''}` : message}</T>
      <T style={[s.small, { color: colors.blue }]}>Rate, fee &amp; quoted-conversion details</T>
    </Pressable>
    <View style={{ gap: 5 }}>
      {['123', '456', '789', `${separator()}0\u232b`].map((row, index) => <View key={index} style={s.row}>
        {[...row].map(key => <Pressable key={key} accessibilityRole="button" accessibilityLabel={key === '\u232b' ? 'Delete last digit' : key}
          disabled={key === separator() && digits(source) === 0}
          style={({ pressed }) => ({ flex: 1, minHeight: 44, backgroundColor: pressed ? colors.line : colors.card, borderRadius: 12, alignItems: 'center', justifyContent: 'center' })}
          onPress={() => setAmount(current => key === '\u232b' ? current.slice(0, -1) : key === separator() ? current.includes(key) ? current : `${current || '0'}${key}` : current.length >= 15 ? current : current === '0' ? key : current + key)}>
          <T style={{ fontFamily: 'Poppins500', fontSize: 24 }}>{key}</T>
        </Pressable>)}
      </View>)}
    </View>
    <Button title="Save expense" disabled={!minor || minor === '0'} onPress={() => {
      if (minor) navigation.navigate('ExpenseEdit', { amount: minor, currency: source, rate });
    }} />
    <Modal visible={details} animationType="slide" onRequestClose={() => setDetails(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}><Page>
        <Title>A reference.{'\n'}Not a promise.</Title>
        <T style={s.muted}>{manual ? 'You are using a manually entered rate.' : message}</T>
        <T>{rate ? `1 ${source} = ${rate.value} ${home}\nObservation: ${rate.date}\nChecked: ${new Date(rate.fetchedAt).toLocaleString()}` : 'No saved rate for this pair.'}</T>
        <T style={s.muted}>Card issuers and cash counters can differ. This app cannot determine whether a product is fairly priced or a merchant is honest.</T>
        <Field label={`Manual rate: ${home} per 1 ${source}`} value={manualText} onChangeText={setManualText} keyboardType="decimal-pad" />
        <Button title="Use manual rate" onPress={() => void model.attempt(async () => {
          setManual(rateSchema.parse({ source, home, value: manualText.replace(separator(), '.'), provider: 'Manual', date: localDate(), fetchedAt: new Date().toISOString() }));
          setDetails(false);
        })} />
        {manual && <Button secondary title="Return to provider rate" onPress={() => { setManual(null); refresh(); }} />}
        <Button secondary title="Refresh daily reference" onPress={refresh} />
        <Field label="Fee estimate, 0 to 25 percent" value={model.preferences.fee} keyboardType="decimal-pad" onChangeText={fee => {
          if (/^\d{1,2}(\.\d{0,2})?$/.test(fee) && Number(fee) <= 25) void model.attempt(() => model.updatePreferences({ fee }));
          else if (!fee) void model.attempt(() => model.updatePreferences({ fee: '0' }));
        }} />
        <Field label={`Merchant's quoted ${home} total (optional)`} value={merchantQuote} onChangeText={setMerchantQuote} keyboardType="decimal-pad" />
        {comparison ? <T style={s.muted}>{comparison}</T> : <T style={s.muted}>Enter a foreign amount first to compare a merchant's home-currency quote.</T>}
        <Button title="Done" onPress={() => setDetails(false)} />
        {model.error ? <T accessibilityRole="alert">{model.error}</T> : null}
      </Page></SafeAreaView>
    </Modal>
  </Page>;
}
