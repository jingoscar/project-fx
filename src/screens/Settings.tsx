import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { useModelContext } from '../model';
import { money } from '../domain';
import { useAction } from '../useAction';
import { UserError } from '../errors';
import { navigation } from '../navigation';
import { dropAllBackgrounds } from '../services/backgrounds';
import { accountConfigured } from '../services/account';
import { eraseAccountNotifications } from '../notifications';
import { shareTextFile } from '../services/export';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { AppleSignIn } from '../components/AppleSignIn';
import { clearAlerts } from '../services/alerts';
import { ActionError, Badge, Button, Card, Group, Hero, Icon, Label, ListRow, Page, PendingStatus, Press, ProTag, T, Title, Toggle, haptic, useTheme } from '../ui';

export function SettingsScreen() {
  const model = useModelContext();
  const { s } = useTheme();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSignout, setConfirmSignout] = useState(false);
  const account = useAction('auth');
  const exporting = useAction();
  const prefs = useAction('storage');
  const [hideSpendDraft, setHideSpendDraft] = useState<boolean | null>(null);
  const { signedIn } = model;
  const pending = model.pending;
  return <Page><ScreenHeader title="Settings." notifications /><Card><View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
    <Badge icon={signedIn ? 'icloud.fill' : 'iphone'} /><View style={{ flex: 1 }}><Label>{signedIn ? 'Apple account connected' : 'Not signed in'}</Label>
    <T style={s.subtitle}>{model.syncStatus}</T></View></View>
    {signedIn ? <T style={s.muted}>One iPhone at a time: signing in to this account on another iPhone signs this one out and removes the account's records from here. They stay safe in your account.</T>
      : <T style={s.muted}>Convert works without an account. Sign in with Apple to keep trips, expenses and piggybanks; they sync to your account. Signing in here signs out any other iPhone.</T>}
    {accountConfigured && (!signedIn || model.syncStatus === 'Sign in again to sync') && <AppleSignIn />}
    {!accountConfigured && <T style={s.muted}>Sign in needs an iOS build with your Supabase project configured.</T>}
    {signedIn && <><Button title="Sync now" icon="arrow.triangle.2.circlepath" disabled={account.pending} loading={model.syncStatus === 'Syncing...'} onPress={() => model.syncNow()} /><Button secondary title="Sign out" disabled={account.pending} icon="rectangle.portrait.and.arrow.right" onPress={() => setConfirmSignout(true)} /></>}
  </Card>
    <ActionError error={account.error} />
    {signedIn && confirmSignout && <Card><T>Sign out? This account's trips and expenses are removed from this iPhone. They stay in your account and come back when you sign in again.</T>
      {!!pending && <T style={s.muted}>{pending} {pending === 1 ? 'change hasn\u2019t' : 'changes haven\u2019t'} uploaded yet. Signing out tries once more; anything that still can't upload is lost. Export a copy first to keep it.</T>}
      <Button destructive title="Sign out of this iPhone" disabled={account.pending} onPress={() => account.run(async () => { await model.signOut(); setConfirmSignout(false); })} /><Button secondary title="Cancel" onPress={() => setConfirmSignout(false)} /></Card>}
    <Label>Conversion defaults</Label><CurrencyPicker label="Home currency" value={model.preferences.home} onChange={home => model.updatePreferences({ home })} />
    <T style={s.muted}>Used for new trips and Everyday spending. Existing trips retain their home currency and historical totals.</T>
    {signedIn && <><Label>Auto-log</Label>
    <Group><ListRow icon="wave.3.right" title="Apple Pay purchases" detail={model.preferences.autoLog ? 'On' : 'Off'} onPress={() => navigation.navigate('AutoLog')} /></Group></>}
    {signedIn && model.everyday === 'open' && <><Label>Everyday</Label>
      <Group><ListRow icon="house.fill" title="Everyday setup" onPress={() => navigation.navigate('EverydaySetup')}
        detail={!model.preferences.everyday.setup ? 'Not set up yet' : `${model.preferences.everyday.cycle === 1 ? 'Calendar months' : `Starts on day ${model.preferences.everyday.cycle}`}${
          model.preferences.everyday.budget !== null && model.preferences.everyday.budgetCurrency === model.preferences.home
            ? ` \u00b7 ${money(model.preferences.everyday.budget, model.preferences.home)} budget` : ''}`} /></Group></>}
    <Label>Home Screen widget</Label>
    {signedIn && <Card style={[s.row, { paddingVertical: 12 }]}><Badge icon="eye.slash.fill" /><T style={{ flex: 1 }}>Hide trip spend</T><Toggle accessibilityLabel="Hide widget spending" disabled={prefs.pending} aria-busy={prefs.pending} value={hideSpendDraft ?? model.preferences.hideSpend} onValueChange={hideSpend => void prefs.run(async () => {
      setHideSpendDraft(hideSpend);
      try { await model.updatePreferences({ hideSpend }); } finally { setHideSpendDraft(null); }
    })} /></Card>}
    {prefs.pending && <PendingStatus label="Saving widget preference..." />}
    <ActionError error={prefs.error} />
    <T style={s.muted}>Long-press your Home Screen or Lock Screen, choose Edit &gt; Add Widget, then Pouchy. Use Edit Widget to pick a saved rate or a trip. Hiding trip spend keeps trip names but removes every amount. Lock Screen and large widgets are part of Pro. Rates are daily references; iOS decides exactly when widgets refresh.</T>
    {!model.entitlementReady ? <Card>
      {model.entitlementError ? <Button title="Retry purchase check" onPress={model.reconcilePro} /> : <PendingStatus label="Checking your purchase..." />}
      <ActionError error={model.entitlementError} />
    </Card> : model.pro ? <Group><ListRow icon="sparkles" title="Manage Pro / restore" onPress={() => navigation.navigate('Pro')} /></Group>
      : <Press accessibilityRole="button" accessibilityLabel="Discover Pouchy Pro" onPress={() => { haptic('select'); navigation.navigate('Pro'); }}>
        <Hero style={[s.row, { padding: 18 }]}>
          <View style={{ flex: 1, gap: 4 }}><ProTag light /><T style={[s.heading, s.white]}>Pouchy Pro</T>
            <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>Unlimited trips, your world map, pacing and more. Buy once.</T></View>
          <Icon name="chevron.right" size={15} color="#fff" fallback={'\u203a'} />
        </Hero>
      </Press>}
    {signedIn && <><Label>Your data</Label>
    <Group>
      <ListRow icon="square.and.arrow.up" title="Get a free copy of my data" pending={exporting.pending} onPress={() => void exporting.run(async () => {
        await shareTextFile('pouchy-data.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), records: model.records, preferences: model.preferences }, null, 2), 'application/json');
      })} />
      <ListRow destructive icon="trash.fill" disabled={account.pending} title="Delete account and data" onPress={() => setConfirmDelete(true)} />
    </Group>
    <ActionError error={exporting.error} />
    {confirmDelete && <Card><T>Permanently delete your cloud account and its records, then erase this account from this iPhone? Apple reauthentication is required. This cannot be undone.</T>
      <Button destructive title="Permanently delete" disabled={account.pending} onPress={() => account.run(async () => {
        const namespace = model.namespace;
        await clearAlerts();
        await model.deleteAccount();
        await eraseAccountNotifications(namespace);
        dropAllBackgrounds(); setConfirmDelete(false);
      })} /><Button secondary title="Cancel" onPress={() => setConfirmDelete(false)} /></Card>}</>}
    <Group>
      <ListRow icon="hand.raised.fill" title="Privacy policy" onPress={async () => {
        const url = process.env.EXPO_PUBLIC_PRIVACY_URL;
        if (!url || !url.startsWith('https://')) throw new UserError('The privacy policy isn\u2019t available yet.');
        await Linking.openURL(url);
      }} />
      <ListRow icon="envelope.fill" title="Contact support" onPress={async () => {
        const url = process.env.EXPO_PUBLIC_SUPPORT_URL;
        if (!url || !url.startsWith('https://')) throw new UserError('Support contact isn\u2019t available yet.');
        await Linking.openURL(url);
      }} />
    </Group>
    <T style={[s.muted, { textAlign: 'center' }]}>Pouchy 1.0.0. Rates: Frankfurter and underlying providers. No bank connections, location tracking or advertising.</T>
  </Page>;
}
