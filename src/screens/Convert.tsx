import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import type { RouteProp } from '@react-navigation/native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Decimal from 'decimal.js';
import { amount as digitsOnly, boardRate, currencyCodes, currencyNames, convert, convertBack, digits, groupTyped, localDate, major, money, parseAmount, rateAge, rateSchema, rateText, separator, ungroupTyped, type Currency, type Rate, type Trip } from '../domain';
import { useModelContext } from '../model';
import { inputMessage, report } from '../errors';
import { useRate } from '../hooks';
import { cachedRate } from '../services/rates';
import { widgetSnapshot, widgetSources } from '../widget';
import { navigation, type Tabs } from '../navigation';
import { Button, Card, EASE_OUT, Field, Group, Hero, Icon, Label, Page, Press, ProTag, Sheet, T, Title, fonts, haptic, useTheme } from '../ui';
import { tripTint } from '../tint';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { Flag } from '../components/Flag';
import { RateChart } from '../components/RateChart';
import { ERASE, Keypad, THOUSAND } from '../components/Keypad';
import { travelNative } from '../../modules/travel-native';

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
// After a swap each row arrives from where the other one was, so the exchange reads as one motion.
const arrive = (from: 'above' | 'below', reduced: boolean) => reduced ? FadeIn.duration(180)
  : (from === 'below' ? FadeInDown : FadeInUp).duration(240).easing(easeOut).withInitialValues({ transform: [{ translateY: from === 'below' ? 14 : -14 }] });

export function ConvertScreen({ route }: { route: RouteProp<Tabs, 'Convert'> }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && r.id === model.preferences.activeTrip && !r.deleted);
  const homeDefault = trip ? trip.home : model.preferences.home;
  const tint = tripTint(trip);
  const fee = model.preferences.fee;
  const [source, setSource] = useState<Currency>(model.preferences.source ?? homeDefault);
  // Fresh installs have no 'from' currency yet: show a placeholder and a hint instead of guessing one.
  const [chosen, setChosen] = useState(!!model.preferences.source);
  const [target, setTarget] = useState<Currency>(homeDefault);
  const [swaps, setSwaps] = useState(0);
  const [amount, setAmount] = useState('');
  const [more, setMore] = useState(false);
  const [manual, setManual] = useState<Rate | null>(null);
  const [details, setDetails] = useState(false);
  const [manualText, setManualText] = useState('');
  const [merchantQuote, setMerchantQuote] = useState('');
  const swapped = swaps % 2 === 1;
  const from = swapped ? target : source;
  const to = swapped ? source : target;
  const { rate: reference, message, loading: checking, refresh } = useRate(source, target);
  const rate = manual?.source === source && manual.home === target ? manual : reference;
  const reduced = useReducedMotion();
  const nudge = useSharedValue(0);
  const nudgeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: nudge.value }] }));
  const decimal = digits(from) === 0 ? null : separator();
  function nextAmount(key: string) {
    if (key === ERASE) return amount.slice(0, -1);
    if (key === decimal) return amount.includes(key) ? amount : `${amount || '0'}${key}`;
    if (key === THOUSAND) return !amount || amount === '0' || amount.length > 12 ? amount : amount + key;
    const fraction = decimal ? amount.split(decimal)[1] : undefined;
    if (amount.length >= 15 || (fraction !== undefined && fraction.length >= digits(from))) return amount;
    return amount === '0' ? key : amount + key;
  }
  function pressKey(key: string) {
    const next = nextAmount(key);
    if (next !== amount) { haptic('select'); setAmount(next); return; }
    haptic('stamp');
    if (!reduced) nudge.value = withSequence(withTiming(7, { duration: 40 }), withSpring(0, { stiffness: 900, damping: 9, velocity: -600 }));
  }
  useEffect(() => {
    if (route.params?.source) { setSource(route.params.source); setChosen(true); setSwaps(0); }
    if (route.params?.reset) setAmount('');
  }, [route.params]);
  useEffect(() => { if (model.preferences.source) { setSource(model.preferences.source); setChosen(true); } setManual(null); }, [model.preferences.source]);
  useEffect(() => { setTarget(homeDefault); setManual(null); }, [homeDefault]);
  let inputError = '';
  let minor: string | null = null;
  let converted: string | null = null;
  try {
    if (amount) {
      minor = parseAmount(amount, from);
      if (rate || from === to) converted = swapped ? convertBack(minor, from, to, rate, fee) : convert(minor, from, to, rate, fee);
    }
  } catch (e) { inputError = inputMessage(e, 'Enter a valid amount.'); }
  // The price abroad, whichever side was typed: what gets saved and compared.
  const foreign = swapped ? converted : minor;
  let comparison = '';
  try {
    if (merchantQuote && foreign && rate) {
      const quoted = parseAmount(merchantQuote, target);
      const baseline = convert(foreign, source, target, rate, '0');
      if (new Decimal(baseline).gt(0)) {
        const diff = new Decimal(quoted).sub(baseline);
        comparison = `${money(diff.abs().toFixed(0), target)} ${diff.gte(0) ? 'above' : 'below'} the reference (${diff.div(baseline).mul(100).abs().toFixed(1)}%). This is not a judgment of the item price.`;
      }
    }
  } catch { comparison = 'Enter an ungrouped, valid amount in your home currency.'; }
  useEffect(() => {
    if (!travelNative) return;
    const native = travelNative;
    let active = true;
    Promise.all(widgetSources(model.preferences.source ?? homeDefault, homeDefault, model.preferences.favorites).map(code => cachedRate(code, homeDefault)))
      .then(rates => active ? native.writeWidget(JSON.stringify(widgetSnapshot({ records: model.records, preferences: model.preferences, pro: model.pro, source: model.preferences.source ?? homeDefault, home: homeDefault, rates }))) : undefined)
      .catch(e => report(e, 'app'));
    return () => { active = false; };
  }, [reference, homeDefault, model.records, model.preferences, model.pro]);
  function pickSource(code: Currency) {
    setSource(code); setChosen(true); setManual(null);
    void model.attempt(() => model.updatePreferences({ source: code }));
  }
  function pickTarget(code: Currency) {
    setTarget(code); setManual(null);
    if (!trip) void model.attempt(() => model.updatePreferences({ home: code }));
  }
  function swap() {
    haptic('select');
    // Carry the result across so the two figures simply trade places.
    setAmount(converted && converted !== '0' ? new Decimal(major(converted, to)).toFixed().replace('.', separator()) : '');
    setSwaps(n => n + 1);
  }
  const sameCurrency = source === target;
  const rateLine = !chosen ? 'Choose a currency to convert from.' : sameCurrency ? 'Same currency. No conversion fee.'
    : rate ? `${rateText({ source, home: target, value: rate.value })}${fee === '0' ? '' : ` \u00b7 ${swapped ? 'after' : 'incl.'} ${fee}% fee`}${rateAge(rate) > 3 ? ' \u00b7 older rate' : ''}`
      : message;
  const shown = !chosen ? '\u2014' : converted ? digitsOnly(converted, to) : amount && !inputError ? '\u2014' : digitsOnly('0', to);

  // At accessibility text sizes the card outgrows the screen, so the page scrolls instead of pinning the keypad.
  return <Page fixed={useWindowDimensions().fontScale <= 1.25} compact>
    <ScreenHeader title="Convert." />
    <Card style={{ padding: 0, gap: 0 }}>
      <Animated.View key={`from${swaps}`} entering={swaps ? arrive('below', reduced) : undefined} style={[styles.row, { zIndex: 2 }]}>
        <CurrencyPicker inline label="Convert from" value={from} placeholder={!chosen}
          hint={chosen ? undefined : `Tap to see all ${currencyCodes.length} currencies`} onChange={code => { setAmount(''); (swapped ? pickTarget : pickSource)(code); }} />
        <Animated.View style={[{ flex: 1 }, nudgeStyle]}>
          <TextInput accessibilityLabel={`Amount in ${from}`} testID="foreign-amount" value={groupTyped(amount)} onChangeText={text => setAmount(ungroupTyped(text))} placeholder="0" placeholderTextColor={c.muted}
            keyboardType="decimal-pad" showSoftInputOnFocus={false} maxLength={20} selectionColor={tint}
            style={[styles.amount, { color: c.ink, fontSize: amount.length > 9 ? 28 : 38 }]} />
        </Animated.View>
      </Animated.View>
      <View style={styles.seam}>
        <View style={[styles.line, { width: 18, backgroundColor: c.line }]} />
        <Press scale={0.9} disabled={!chosen} accessibilityRole="button" accessibilityLabel={`Swap, convert ${to} to ${from}`} onPress={swap}>
          <View style={[styles.swap, { backgroundColor: tint }]}>
            <Animated.View style={{ transform: [{ rotate: `${swaps * 180}deg` }], transitionProperty: 'transform', transitionDuration: reduced ? 0 : 320, transitionTimingFunction: EASE_OUT }}>
              <Icon name="arrow.up.arrow.down" size={15} color="#fff" fallback={'\u21c5'} />
            </Animated.View>
          </View>
        </Press>
        <View style={[styles.line, { flex: 1, backgroundColor: c.line }]} />
      </View>
      <Animated.View key={`to${swaps}`} entering={swaps ? arrive('above', reduced) : undefined} style={[styles.row, { paddingTop: 10, paddingBottom: 6 }]}>
        <CurrencyPicker inline label="Convert to" value={to} onChange={swapped ? pickSource : pickTarget} />
        <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`${shown} ${to}`} accessibilityHint={more ? 'Hides other currencies' : 'Shows this price in more currencies'}
          accessibilityState={{ expanded: more }} onPress={() => { haptic('select'); setMore(m => !m); }}>
          <T adjustsFontSizeToFit numberOfLines={1} style={[styles.amount, { color: converted ? c.ink : c.muted }]}>{shown}</T>
        </Pressable>
      </Animated.View>
      <View style={[styles.row, { paddingTop: 0, paddingBottom: 14, minHeight: 44 }]}>
        <Pressable style={{ flex: 1, minHeight: 36, justifyContent: 'center' }} accessibilityRole="button" accessibilityHint="Opens rate, fee and quote details"
          onPress={() => { haptic('select'); setDetails(true); }}>
          <T numberOfLines={2} style={[s.small, { color: c.muted }]}>{rateLine} <T style={[s.small, { color: c.accent, fontWeight: '600' }]}>Details</T></T>
        </Pressable>
        {chosen && !!foreign && foreign !== '0' && <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
          <Press accessibilityRole="button" accessibilityLabel={`Save ${digitsOnly(foreign, source)} ${source} as an expense`}
            onPress={() => { haptic('tap'); navigation.navigate('ExpenseEdit', { amount: foreign, currency: source, rate }); }}>
            <View style={[styles.save, { backgroundColor: tint }]}>
              <Icon name="plus" size={13} color="#fff" fallback="+" />
              <T style={styles.saveText}>Save</T>
            </View>
          </Press>
        </Animated.View>}
      </View>
      {more && <Animated.View entering={reduced ? FadeIn.duration(150) : FadeInUp.duration(200).easing(easeOut).withInitialValues({ transform: [{ translateY: -6 }] })} exiting={FadeOut.duration(120)}>
        <AlsoIn source={source} exclude={[source, target]} minor={foreign} fee={fee} />
      </Animated.View>}
    </Card>
    {model.pro && <FavouriteRates to={to} from={from} tint={tint} onPick={code => { setAmount(''); (swapped ? pickTarget : pickSource)(code); }} />}
    {inputError ? <T accessibilityRole="alert" style={[s.small, { color: c.danger, paddingHorizontal: 4 }]}>{inputError}</T> : null}
    <View style={{ flexGrow: 1, flexBasis: 0 }} />
    <Keypad decimal={decimal} tint={tint} onKey={pressKey} onClear={() => { if (amount) { haptic('stamp'); setAmount(''); } }} />
    <Sheet visible={details} onClose={() => setDetails(false)}><Page>
      <Title>A reference.{'\n'}Not a promise.</Title>
      <T style={s.muted}>{manual ? 'You are using a manually entered rate.' : message}</T>
      <Hero style={{ gap: 4 }}>
        {rate ? <>
          <Label light>{rate.provider}</Label>
          <T adjustsFontSizeToFit numberOfLines={2} style={[s.amount, s.white, { fontSize: 28, lineHeight: 34 }]}>{`1 ${source} = ${rate.value} ${target}`}</T>
          <T style={[s.small, s.white]}>{`Observation: ${rate.date}\nChecked: ${new Date(rate.fetchedAt).toLocaleString()}`}</T>
        </> : <T style={[s.subtitle, s.white]}>No saved rate for this pair.</T>}
      </Hero>
      {!sameCurrency && <RateChart source={source} home={target} />}
      <T style={s.muted}>Card issuers and cash counters can differ. This app cannot determine whether a product is fairly priced or a merchant is honest.</T>
      <Card>
        <Field label={`Manual rate: ${target} per 1 ${source}`} value={manualText} onChangeText={setManualText} keyboardType="decimal-pad" />
        <Button title="Use manual rate" icon="pencil" onPress={() => void model.attempt(async () => {
          setManual(rateSchema.parse({ source, home: target, value: manualText.replace(separator(), '.'), provider: 'Manual', date: localDate(), fetchedAt: new Date().toISOString() }));
          setDetails(false);
        })} />
        {manual && <Button secondary title="Return to provider rate" onPress={() => { setManual(null); refresh(); }} />}
        <Button secondary icon="arrow.clockwise" title="Refresh daily reference" loading={checking} onPress={refresh} />
      </Card>
      <Card>
        <Field label="Fee estimate, 0 to 25 percent" value={fee} keyboardType="decimal-pad" onChangeText={next => {
          if (/^\d{1,2}(\.\d{0,2})?$/.test(next) && Number(next) <= 25) void model.attempt(() => model.updatePreferences({ fee: next }));
          else if (!next) void model.attempt(() => model.updatePreferences({ fee: '0' }));
        }} />
      </Card>
      <Card>
        <Field label={`Merchant's quoted ${target} total (optional)`} value={merchantQuote} onChangeText={setMerchantQuote} keyboardType="decimal-pad" />
        {comparison ? <T style={s.muted}>{comparison}</T> : <T style={s.muted}>Enter a price first to compare a merchant's {target} quote.</T>}
      </Card>
      {model.error ? <T accessibilityRole="alert" style={{ color: c.danger }}>{model.error.message}</T> : null}
    </Page></Sheet>
  </Page>;
}

// Pro: the same foreign price in up to three more currencies, taken from the user's starred favourites.
function AlsoIn({ source, exclude, minor, fee }: { source: Currency; exclude: Currency[]; minor: string | null; fee: string }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const extras = model.preferences.favorites.filter(code => !exclude.includes(code)).slice(0, 3);
  if (!model.pro) return <Press accessibilityRole="button" accessibilityLabel="See this price in more currencies, a Pro feature"
    onPress={() => { haptic('select'); navigation.navigate('Pro', { reason: 'multi' }); }}>
    <View style={[styles.extra, { borderTopColor: c.line }]}>
      <Icon name="square.stack.3d.up.fill" size={15} color={c.accent} />
      <T numberOfLines={1} style={[s.muted, { flex: 1, color: c.ink }]}>See this price in {extras.length ? extras.join(', ') : 'more currencies'}</T>
      <ProTag />
    </View>
  </Press>;
  if (!extras.length) return <View style={[styles.extra, { borderTopColor: c.line }]}>
    <T style={[s.small, { color: c.muted }]}>Star currencies in the currency picker to see this price in them too.</T>
  </View>;
  return <>{extras.map(code => <AlsoInRow key={code} source={source} target={code} minor={minor} fee={fee} />)}</>;
}
function AlsoInRow({ source, target, minor, fee }: { source: Currency; target: Currency; minor: string | null; fee: string }) {
  const { c } = useTheme();
  const { rate } = useRate(source, target);
  let value = '\u2014';
  try { if (minor && rate) value = money(convert(minor, source, target, rate, fee), target); } catch { value = '\u2014'; }
  return <View style={[styles.extra, { borderTopColor: c.line }]} accessible accessibilityLabel={`In ${target}: ${value}`}>
    <Flag code={target} size={22} />
    <T style={{ flex: 1, color: c.muted }}>{target}</T>
    <T numberOfLines={1} style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{value}</T>
  </View>;
}
// Pro: a board of reference rates from each starred currency into the current target. Tap one to convert from it.
// Fixed height, so loading and errors never shift the keypad.
function FavouriteRates({ to, from, tint, onPick }: { to: Currency; from: Currency; tint: string; onPick: (code: Currency) => void }) {
  const model = useModelContext();
  const { c } = useTheme();
  const [editing, setEditing] = useState(false);
  const shown = model.preferences.favorites.filter(code => code !== to);
  return <View style={styles.board}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      <Press scale={0.95} accessibilityRole="button" accessibilityLabel="Edit favourite rates" onPress={() => { haptic('select'); setEditing(true); }}>
        <View style={[styles.tile, styles.edit, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Icon name={shown.length ? 'pencil' : 'plus'} size={15} color={c.accent} fallback={shown.length ? '\u270e' : '+'} />
        </View>
      </Press>
      {shown.map(code => <FavouriteRate key={code} source={code} home={to} active={code === from} tint={tint} onPress={() => { haptic('select'); onPick(code); }} />)}
    </ScrollView>
    <FavouritesSheet visible={editing} onClose={() => setEditing(false)} />
  </View>;
}
function FavouriteRate({ source, home, active, tint, onPress }: { source: Currency; home: Currency; active: boolean; tint: string; onPress: () => void }) {
  const { c } = useTheme();
  const { rate } = useRate(source, home);
  const quote = rate ? boardRate(rate.value) : null;
  return <Press accessibilityRole="button" accessibilityState={{ selected: active }}
    accessibilityLabel={quote ? `${quote.unit} ${source} equals ${quote.value} ${home}` : `${source} to ${home}, rate unavailable`}
    accessibilityHint={`Converts from ${source}`} onPress={onPress}>
    <View style={[styles.tile, { backgroundColor: c.surface, borderColor: active ? tint : c.line }]}>
      <Flag code={source} size={26} />
      <View>
        <T style={[styles.tileLabel, { color: c.muted }]}>{quote?.unit ?? 1} {source}</T>
        <T style={styles.tileValue}>{quote?.value ?? '\u2014'}<T style={[styles.tileLabel, { color: c.muted }]}> {home}</T></T>
      </View>
    </View>
  </Press>;
}
function FavouritesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  // Local draft so quick successive taps build on each other instead of on a not-yet-saved preference.
  const [draft, setDraft] = useState(model.preferences.favorites);
  useEffect(() => { if (visible) setDraft(model.preferences.favorites); }, [visible]);
  function toggle(code: Currency) {
    haptic('select');
    const next = draft.includes(code) ? draft.filter(f => f !== code) : [...draft, code];
    setDraft(next);
    void model.attempt(() => model.updatePreferences({ favorites: next }), 'storage');
  }
  return <Sheet visible={visible} onClose={onClose}><Page>
    <Title>Favourite rates.</Title>
    <T style={s.muted}>Shown on Convert. They also lead the currency picker and feed your widgets.</T>
    <Group>{currencyCodes.map(code => {
      const on = draft.includes(code);
      return <Pressable key={code} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${code}, ${currencyNames[code]}`}
        onPress={() => toggle(code)} style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}>
        <Flag code={code} />
        <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>{code}</T><T style={s.muted}>{currencyNames[code]}</T></View>
        <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? c.accent : c.line} fallback={on ? '\u2713' : '\u25cb'} />
      </Pressable>;
    })}</Group>
  </Page></Sheet>;
}
const styles = StyleSheet.create({
  board: { height: 56 },
  tile: { height: 56, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, paddingLeft: 10, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  edit: { width: 48, paddingLeft: 0, paddingRight: 0, justifyContent: 'center' },
  tileLabel: { fontSize: 11, lineHeight: 14, fontWeight: '500', fontVariant: ['tabular-nums'] },
  tileValue: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10 },
  amount: { fontFamily: fonts.semibold, fontSize: 38, lineHeight: 46, letterSpacing: -1.2, fontVariant: ['tabular-nums'], textAlign: 'right', padding: 0 },
  seam: { flexDirection: 'row', alignItems: 'center' },
  line: { height: StyleSheet.hairlineWidth },
  swap: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  save: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderCurve: 'continuous' },
  saveText: { color: '#fff', fontSize: 15, lineHeight: 20, fontWeight: '600' },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth },
});
