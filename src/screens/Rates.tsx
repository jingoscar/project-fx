import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { StackActions, useFocusEffect, type RouteProp } from '@react-navigation/native';
import { boardRate, firstAlert, formatDay, localDate, rateSchema, separator, trendLabel, type Currency } from '../domain';
import { useModelContext } from '../model';
import { report, type Issue } from '../errors';
import { useRate, useTrend } from '../hooks';
import { useAction } from '../useAction';
import { navigation, type Routes } from '../navigation';
import { alertsAvailable, listAlerts, setAlert, type AlertFrequency } from '../services/alerts';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { RateChart } from '../components/RateChart';
import { ScreenHeader } from '../components/ScreenHeader';
import { ActionError, Badge, Button, Card, Field, Group, Icon, Label, ListRow, Page, PendingStatus, Press, Sheet, T, Title, TrendMark, haptic, useTheme } from '../ui';

const frequencies: { value: AlertFrequency; title: string; detail: string }[] = [
  { value: 'daily', title: 'Daily', detail: 'Around 9:00 whenever there\u2019s a new reference rate. None after weekends or holidays.' },
  { value: 'weekly', title: 'Weekly', detail: 'Mondays around 9:00, with the change over the week.' },
];

// A pair's own page: change either currency, read its history, track it, or set your own rate for Convert.
export function RatesScreen({ route }: { route: RouteProp<Routes, 'Rates'> }) {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [source, setSource] = useState<Currency>(route.params.source);
  const [home, setHome] = useState<Currency>(route.params.home);
  const { rate, message, loading, refresh, issue } = useRate(source, home);
  const [savedAlerts, setSavedAlerts] = useState<{ key: string; all: Awaited<ReturnType<typeof listAlerts>> } | null>(null);
  const [alertError, setAlertError] = useState<Issue | null>(null);
  const alertOff = useAction('app');
  const [editing, setEditing] = useState(false);
  const [manualText, setManualText] = useState(route.params.manual ?? '');
  const [manualError, setManualError] = useState('');
  const [revision, setRevision] = useState(0);
  const alertKey = `${source}/${home}/${revision}`;
  const alertsReady = savedAlerts?.key === alertKey;
  const alert = alertsReady ? savedAlerts.all.find(a => a.source === source && a.home === home)?.frequency ?? null : null;
  const others = alertsReady ? savedAlerts.all.filter(a => a.source !== source || a.home !== home) : [];
  const same = source === home;
  const quote = rate && !same ? boardRate(rate.value) : null;
  const trend = useTrend(rate);
  const manualActive = !!route.params.manual && route.params.source === source && route.params.home === home;
  // Alerts can change on a pair pushed on top of this one, so reload the list on return.
  useFocusEffect(useCallback(() => {
    if (!alertsAvailable) return;
    let active = true;
    setSavedAlerts(null); setAlertError(null);
    listAlerts().then(all => { if (active) setSavedAlerts({ key: alertKey, all }); })
      .catch(e => { const issue = report(e, 'storage'); if (active) setAlertError(issue); });
    return () => { active = false; };
  }, [alertKey]));
  function swap() {
    haptic('select');
    setSource(home); setHome(source);
  }
  function backToConvert(manual: string | null) {
    navigation.dispatch(StackActions.popTo('Main', { screen: 'Convert', params: { source, home, manual } }));
  }
  function turnOff() {
    Alert.alert('Turn off this alert?', `You\u2019ll no longer get ${source} to ${home} rate alerts.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn off', style: 'destructive', onPress: () => void alertOff.run(async () => {
        await setAlert(source, home, null);
        haptic('success');
        setRevision(n => n + 1);
        model.setNotice({ text: `${source} to ${home} alert turned off.`, undo: null });
      }) },
    ]);
  }
  const current = frequencies.find(f => f.value === alert);
  return <Page>
    <ScreenHeader title="Rates." />
    <Card style={{ gap: 10 }}>
      <View style={[s.row, { gap: 8 }]}>
        <CurrencyPicker inline label="From" value={source} onChange={setSource} />
        <Press scale={0.9} accessibilityRole="button" accessibilityLabel={`Swap, show ${home} to ${source}`} onPress={swap}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
            <Icon name="arrow.left.arrow.right" size={15} color={c.accent} fallback={'\u21c4'} />
          </View>
        </Press>
        <CurrencyPicker inline label="To" value={home} onChange={setHome} />
      </View>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 8 }]} accessible
        accessibilityLabel={quote ? `${quote.unit} ${source} equals ${quote.value} ${home}. ${trendLabel(trend)}` : undefined}>
        <T adjustsFontSizeToFit numberOfLines={1} style={[s.amount, { flexShrink: 1, fontSize: 32, lineHeight: 40 }]}>
          {same ? `${home} to ${home}` : quote ? `${quote.unit} ${source} = ${quote.value} ${home}` : '\u2014'}
        </T>
        {quote && <TrendMark trend={trend} size={14} />}
      </View>
      {loading && !same ? <PendingStatus label={rate ? `Updating reference. Saved rate from ${formatDay(rate.date)}.` : message} />
        : <T style={s.muted}>{same ? 'Choose two different currencies to see a rate.' : rate && !issue ? `${rate.provider} reference for ${formatDay(rate.date)}` : message}</T>}
    </Card>
    {!same && <RateChart source={source} home={home} />}
    {!same && alertsAvailable && <Card style={{ gap: 12 }}>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
        <Badge icon={alert ? 'bell.fill' : 'bell'} />
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>{current ? `${current.title} alert on` : 'Track this rate'}</T>
          <T style={s.muted}>{current ? current.detail : `Get the ${source} to ${home} rate around 9:00 your time, daily or weekly.`}</T>
        </View>
      </View>
      {!alertsReady && !alertError && <PendingStatus label="Checking saved alerts..." />}
      <ActionError error={alertError} />
      {alertError && <Button secondary title="Retry alerts" onPress={() => setRevision(n => n + 1)} />}
      {alert ? <View style={[s.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}><Button secondary disabled={alertOff.pending} title="Change" onPress={() => setEditing(true)} /></View>
        <View style={{ flex: 1 }}><Button secondary destructive title="Turn off" loading={alertOff.pending} onPress={turnOff} /></View>
      </View> : <Button title="Set up rate alert" icon="bell.fill" disabled={!alertsReady || alertOff.pending} onPress={() => setEditing(true)} />}
      <ActionError error={alertOff.error} />
    </Card>}
    {others.length > 0 && <>
      <Label>Your other alerts</Label>
      <Group>{others.map(a => <ListRow key={`${a.source}/${a.home}`} icon="bell.fill" title={`${a.source} to ${a.home}`}
        detail={a.frequency === 'daily' ? 'Daily' : 'Weekly'} onPress={() => navigation.dispatch(StackActions.push('Rates', { source: a.source, home: a.home }))} />)}</Group>
    </>}
    {!same && <>
      <Label>Your own rate</Label>
      <Card style={{ gap: 12 }}>
        <Field label={`${home} per 1 ${source}`} value={manualText} keyboardType="decimal-pad"
          onChangeText={text => { setManualText(text); setManualError(''); }} />
        {!!manualError && <T accessibilityRole="alert" style={[s.small, { color: c.danger }]}>{manualError}</T>}
        <Button title="Use in Convert" icon="pencil" disabled={!manualText} onPress={() => {
          const value = manualText.replace(separator(), '.');
          const parsed = rateSchema.safeParse({ source, home, value, provider: 'Manual', date: localDate(), fetchedAt: new Date().toISOString() });
          if (!parsed.success) { setManualError('Enter a rate greater than zero, like 4.85.'); return; }
          backToConvert(value);
        }} />
        {manualActive && <Button secondary title="Return to provider rate" onPress={() => backToConvert(null)} />}
        <Button secondary icon="arrow.clockwise" title="Refresh daily reference" loading={loading} onPress={refresh} />
      </Card>
    </>}
    <T style={s.muted}>Reference rates are a benchmark. Card issuers and cash counters can differ.</T>
    {alertsAvailable && editing && alertsReady && <AlertSheet key={`${source}/${home}`} rate={rate} visible={editing} source={source} home={home} current={alert} onClose={() => setEditing(false)}
      onSaved={frequency => {
        setEditing(false);
        haptic('success');
        setRevision(n => n + 1);
        const name = frequency === 'daily' ? 'Daily' : 'Weekly';
        model.setNotice({ text: alert ? `Changed to ${name.toLowerCase()} ${source} to ${home} alerts.`
          : `${name} alert set for ${source} to ${home}. First one ${firstAlert(frequency, new Date())}.`, undo: null });
      }} />}
  </Page>;
}

// The confirm step: choose how often, see what will arrive, then save.
function AlertSheet({ visible, source, home, current, onClose, onSaved, rate }: {
  visible: boolean; source: Currency; home: Currency; current: AlertFrequency | null; onClose: () => void; onSaved: (frequency: AlertFrequency) => void;
  rate: ReturnType<typeof useRate>['rate'];
}) {
  const { c, s } = useTheme();
  const [choice, setChoice] = useState<AlertFrequency>(current ?? 'daily');
  const save = useAction('app');
  useEffect(() => { if (visible) { setChoice(current ?? 'daily'); save.clearError(); } }, [visible]);
  const quote = rate ? boardRate(rate.value) : null;
  const unchanged = choice === current;
  return <Sheet visible={visible} onClose={onClose}><Page>
    <Title>Rate alert.</Title>
    <T style={s.muted}>{`${source} to ${home}, sent as a notification around 9:00 your time. Free, and you can turn it off anytime.`}</T>
    <Group>{frequencies.map(f => {
      const on = f.value === choice;
      return <Pressable key={f.value} disabled={save.pending} accessibilityRole="radio" aria-checked={on} aria-disabled={save.pending} accessibilityLabel={`${f.title}. ${f.detail}`}
        onPress={() => { haptic('select'); setChoice(f.value); save.clearError(); }} style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.fill }]}>
        <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>{f.title}</T><T style={s.muted}>{f.detail}</T></View>
        <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? c.accent : c.line} fallback={on ? '\u2713' : '\u25cb'} />
      </Pressable>;
    })}</Group>
    <Label>Preview</Label>
    <Card style={{ gap: 2 }} accessible accessibilityLabel={`Example notification: ${source} to ${home}`}>
      <T style={[s.small, { color: c.muted }]}>POUCHY</T>
      <T style={{ fontWeight: '600' }}>{`${source} to ${home}`}</T>
      <T style={s.muted}>{`${quote ? `${quote.unit} ${source} = ${quote.value} ${home}` : `The ${source} to ${home} rate`}, with the change ${choice === 'daily' ? 'since the previous rate' : 'over the week'}.`}</T>
    </Card>
    <ActionError error={save.error} />
    <Button title={current ? (unchanged ? 'Done' : 'Save changes') : `Set ${choice} alert`} loading={save.pending} icon="bell.fill" onPress={() => save.run(async () => {
      if (unchanged) { onClose(); return; }
      await setAlert(source, home, choice);
      onSaved(choice);
    })} />
  </Page></Sheet>;
}
