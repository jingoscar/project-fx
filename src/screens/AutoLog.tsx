import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { formatDay, money, type Expense } from '../domain';
import { useModelContext } from '../model';
import { travelNative } from '../../modules/travel-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Button, Card, Hero, Icon, Label, Page, T, Toggle, useTheme } from '../ui';

const steps = [
  'In Shortcuts, open Automation and tap +.',
  'Choose Wallet, pick your cards, select Run Immediately, then tap Next.',
  'Tap New Blank Automation, then add Pouchy\u2019s Log Expense action.',
  'Tap Amount and choose Shortcut Input, then Amount. Do the same for Merchant.',
];

export function AutoLogScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [notify, setNotify] = useState<boolean | null>(null);
  const on = model.preferences.autoLog;
  const latest = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.source === 'wallet')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  const toCheck = model.records.filter(r => r.kind === 'expense' && !r.deleted && r.review).length;
  return <Page><ScreenHeader title="Auto-log." />
    <Hero style={{ gap: 10 }}>
      <Icon name="wave.3.right.circle.fill" size={40} color="#fff" />
      <T style={[s.title, s.white]}>Tap to pay.{'\n'}It's logged.</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>Each Apple Pay purchase goes into the trip you're on, or into Everyday. Pouchy never connects to your bank.</T>
    </Hero>
    <Card style={{ gap: 12 }}>
      <View style={s.row}><Badge icon="bolt.fill" /><T style={{ flex: 1, fontWeight: '600' }}>Auto-log Apple Pay</T>
        <Toggle accessibilityLabel="Auto-log Apple Pay" disabled={!travelNative} value={on} onValueChange={autoLog => void model.attempt(async () => {
          await model.updatePreferences({ autoLog });
          if (autoLog && travelNative) setNotify(await travelNative.requestNotifications());
        })} /></View>
      <T style={s.muted}>{!travelNative ? 'Auto-log needs the Pouchy app on iPhone.'
        : !on ? 'Off. Shortcuts can\u2019t add purchases until you turn this on.'
        : latest ? `Last logged: ${latest.name || latest.category}, ${money(latest.amount, latest.currency)} on ${formatDay(latest.date)}.`
        : 'On. Waiting for your next tap.'}</T>
      {notify === false && <T style={[s.muted, { color: c.warning }]}>Notifications are off. Purchases still log; turn them on in Settings to hear about each one.</T>}
      {!!toCheck && <T style={s.muted}>{toCheck === 1 ? '1 purchase is' : `${toCheck} purchases are`} waiting for a quick check. Look for the Auto tag.</T>}
    </Card>
    <Label>Set up once in Shortcuts</Label>
    <Card style={{ gap: 14 }}>
      {steps.map((step, i) => <View key={step} style={[s.row, { alignItems: 'flex-start', justifyContent: 'flex-start' }]}>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.ink }}>
          <T style={[s.small, { color: c.inverse, fontWeight: '700' }]}>{i + 1}</T>
        </View>
        <T style={{ flex: 1, paddingTop: 2 }}>{step}</T>
      </View>)}
    </Card>
    <Button title="Open Shortcuts" icon="arrow.up.forward.app" onPress={() => void model.attempt(() => Linking.openURL('shortcuts://'))} />
    <T style={s.muted}>New purchases get an Auto tag. Pouchy picks the category you last used for that merchant, and flags lookalikes as possible duplicates. Nothing is deleted for you.</T>
  </Page>;
}
