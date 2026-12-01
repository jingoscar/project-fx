import React, { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { formatDay, money, type Expense } from '../domain';
import { useModelContext } from '../model';
import { useAction } from '../useAction';
import { travelNative } from '../../modules/travel-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { AutoLogFlow, stepDiagrams } from '../components/AutoLogDiagrams';
import { ActionError, Badge, Button, Card, Hero, Icon, Label, Page, PendingStatus, Segmented, T, Toggle, useTheme } from '../ui';

const guides = {
  ios26: [
    'Open Shortcuts and tap Automation at the bottom. Tap New Automation, or + at the top right if you already have one.',
    'Scroll down and tap Wallet, \u201CWhen I tap a Wallet Card or Pass\u201D. On iOS 17 it\u2019s called Transaction.',
    'Under When I tap, choose the cards you pay with. Pick Run Immediately so it never asks, then tap Next.',
    'Tap New Blank Automation. Search for Log Expense and tap the one from Pouchy.',
    'Tap Amount, choose Shortcut Input above the keyboard, tap that token and pick Amount. Do the same for Merchant, picking Merchant. Tap Done.',
  ],
  ios27: [
    'Open Shortcuts and tap + at the bottom of All Shortcuts.',
    'A new shortcut asks what you want it to do. Tap Edit to build it yourself.',
    'Add the trigger: search for Notification and pick the one under Automation, \u201CWhen I receive a notification from\u201D.',
    'Tap the app in the trigger and choose Wallet. Keep Automation on so it runs by itself, and turn Notify off.',
    'In the search field at the bottom, search for Log Expense and pick the one from Pouchy. Tap Amount and choose Body, then tap Merchant and choose Subtitle. It reads \u201CLog Body at Subtitle in Pouchy\u201D.',
  ],
};
const versions = [{ value: 'ios26', title: 'iOS 17 to 26' }, { value: 'ios27', title: 'iOS 27' }] as const;

export function AutoLogScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const [notify, setNotify] = useState<boolean | null>(null);
  const toggle = useAction('storage');
  const [draft, setDraft] = useState<boolean | null>(null);
  const [version, setVersion] = useState<keyof typeof guides>(Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 27 ? 'ios27' : 'ios26');
  const steps = guides[version];
  const diagrams = stepDiagrams[version];
  const on = draft ?? model.preferences.autoLog;
  const latest = model.records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.source === 'wallet')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  const toCheck = model.records.filter(r => r.kind === 'expense' && !r.deleted && r.review).length;
  return <Page><ScreenHeader title="Auto-log." />
    <Hero style={{ gap: 10 }}>
      <Icon name="wave.3.right.circle.fill" size={40} color="#fff" />
      <T style={[s.title, s.white]}>Tap to pay.{'\n'}Pouchy notes it.</T>
      <T style={[s.small, { color: 'rgba(255,255,255,0.85)' }]}>Each Apple Pay purchase is saved to the open trip that covers today, or to Everyday with Pro, the next time you open Pouchy. Without Pro, purchases outside a trip wait safely until a trip covers them or you upgrade. Pouchy never connects to your bank.</T>
    </Hero>
    <Card style={{ gap: 12 }}>
      <View style={s.row}><Badge icon="bolt.fill" /><T style={{ flex: 1, fontWeight: '600' }}>Auto-log Apple Pay</T>
        <Toggle accessibilityLabel="Auto-log Apple Pay" disabled={!travelNative || toggle.pending} aria-busy={toggle.pending} value={on} onValueChange={autoLog => void toggle.run(async () => {
          setDraft(autoLog);
          try {
            await model.updatePreferences({ autoLog });
            if (autoLog && travelNative) setNotify(await travelNative.requestNotifications());
          } finally { setDraft(null); }
        })} /></View>
      {toggle.pending && <PendingStatus label="Updating auto-log..." />}
      <ActionError error={toggle.error} />
      <T style={s.muted}>{!travelNative ? 'Auto-log needs the Pouchy app on iPhone.'
        : !on ? 'Off. Shortcuts can\u2019t add purchases until you turn this on.'
        : latest ? `Last logged: ${latest.name || latest.category}, ${money(latest.amount, latest.currency)} on ${formatDay(latest.date)}.`
        : 'On. Waiting for your next tap.'}</T>
      {notify === false && <T style={[s.muted, { color: c.warning }]}>Notifications are off. Purchases still log; turn them on in Settings to hear about each one.</T>}
      {!!toCheck && <T style={s.muted}>{toCheck === 1 ? '1 purchase is' : `${toCheck} purchases are`} waiting for a quick check. Look for the Auto tag.</T>}
    </Card>
    <Label>How it works</Label>
    <Card><AutoLogFlow /></Card>
    <Label>Set up once in Shortcuts</Label>
    <Segmented options={[...versions]} value={version} onChange={setVersion} />
    <Card style={{ gap: 18 }}>
      {steps.map((step, i) => {
        const Diagram = diagrams[i];
        return <View key={`${version}${i}`} style={{ gap: 10 }}>
          <View style={[s.row, { alignItems: 'flex-start', justifyContent: 'flex-start' }]}>
            <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.ink }}>
              <T style={[s.small, { color: c.inverse, fontWeight: '700' }]}>{i + 1}</T>
            </View>
            <T style={{ flex: 1, paddingTop: 2 }}>{step}</T>
          </View>
          <Diagram />
        </View>;
      })}
    </Card>
    <T style={s.muted}>{version === 'ios26' ? 'Screens from iOS 26. Your cards show under When I tap.' : 'Screens from iOS 27.'} Whichever version you have, what matters is that the automation runs without asking.</T>
    <Button title="Open Shortcuts" icon="arrow.up.forward.app" onPress={() => Linking.openURL('shortcuts://')} />
    <T style={s.muted}>{version === 'ios26' ? 'Only Apple Pay purchases on the cards you chose are caught.' : 'Purchases are read from Wallet\u2019s notifications, so keep them on for Wallet.'} New purchases get an Auto tag. Pouchy uses the category you last picked for that merchant, or Other, and flags lookalikes as possible duplicates. Nothing is deleted for you.</T>
  </Page>;
}
