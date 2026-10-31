import React, { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import { useModelContext } from '../model';
import { UserError } from '../errors';
import { navigation } from '../navigation';
import { eraseNamespace, importGuest, loadRecords } from '../data/repository';
import { dropAllBackgrounds } from '../services/backgrounds';
import { acceptRemote, accountConfigured, deleteAccount, signIn, supabase } from '../services/account';
import { shareTextFile } from '../services/export';
import { travelNative } from '../../modules/travel-native';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Button, Card, Group, Hero, Icon, Label, ListRow, Page, Press, ProTag, T, Title, Toggle, haptic, useTheme } from '../ui';

export function SettingsScreen() {
  const model = useModelContext();
  const { s, dark } = useTheme();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSignout, setConfirmSignout] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const signedIn = model.namespace !== 'guest';
  async function clearWidget() {
    if (travelNative) await travelNative.writeWidget(JSON.stringify({ version: 1, source: '', home: '', quote: 'Open Pouchy', rateDate: '', tripId: '', spend: null, updatedAt: new Date().toISOString() }));
  }
  return <Page><ScreenHeader title="Settings." /><Card><View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
    <Badge icon={signedIn ? 'icloud.fill' : 'iphone'} /><View style={{ flex: 1 }}><Label>{signedIn ? 'Apple account connected' : 'On this device'}</Label>
    <T style={s.subtitle}>{model.syncStatus}</T></View></View><T style={s.muted}>Start without an account. Apple sign-in adds optional cross-device sync.</T>
    {!signedIn && Platform.OS === 'ios' && accountConfigured
      ? <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN} buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK} cornerRadius={26} style={{ height: 52 }}
        onPress={() => void model.attempt(async () => { await signIn(); setConfirmImport(true); }, 'auth')} />
      : !signedIn && <T style={s.muted}>Apple sync needs an iOS build with your Supabase project configured. Local use is fully available.</T>}
    {signedIn && <><Button title="Sync now" icon="arrow.triangle.2.circlepath" loading={model.busy} onPress={() => void model.syncNow()} /><Button secondary title="Import this device's guest trips" icon="square.and.arrow.down" onPress={() => setConfirmImport(true)} /><Button secondary title="Sign out" icon="rectangle.portrait.and.arrow.right" onPress={() => setConfirmSignout(true)} /></>}
  </Card>
    {confirmImport && signedIn && <Card><T>Add this device's guest trips to your Apple account? Guest originals remain on this device until you erase them.</T><Button title="Import and sync" onPress={() => void model.attempt(async () => { await importGuest(model.namespace); await model.reload(); setConfirmImport(false); await model.syncNow(); })} /><Button secondary title="Not now" onPress={() => setConfirmImport(false)} /></Card>}
    {confirmSignout && <Card><T>Sign out? Local account records remain protected in their own namespace. They are never uploaded to a different account. Sync or export first if changes are pending.</T><Button destructive title="Sign out of this device" onPress={() => void model.attempt(async () => { await clearWidget(); const { error } = await supabase().auth.signOut({ scope: 'local' }); if (error) throw error; setConfirmSignout(false); })} /><Button secondary title="Cancel" onPress={() => setConfirmSignout(false)} /></Card>}
    {model.conflict && <Card><Title>Sync conflict.</Title><T style={s.muted}>Local version (export before replacing):</T><T selectable style={s.small}>{JSON.stringify(model.conflict.local, null, 2)}</T><T style={s.muted}>Other device:</T><T selectable style={s.small}>{JSON.stringify(model.conflict.remote, null, 2)}</T>
      <Button secondary title="Export local version" icon="square.and.arrow.up" onPress={() => void model.attempt(() => shareTextFile('pouchy-conflict.json', JSON.stringify(model.conflict!.local, null, 2), 'application/json'))} />
      <Button title="Use other device's version" onPress={() => void model.attempt(async () => { await acceptRemote(model.namespace, model.conflict!); await model.reload(); await model.syncNow(); })} />
      <T style={s.muted}>Replacing also discards later pending edits to this record. Export first to retain them.</T></Card>}
    <Label>Conversion defaults</Label><CurrencyPicker label="Home currency" value={model.preferences.home} onChange={home => void model.attempt(() => model.updatePreferences({ home }))} />
    <T style={s.muted}>Used for new trips and Everyday spending. Existing trips retain their home currency and historical totals. Fee settings are in Convert &gt; Rate details.</T>
    <Label>Auto-log</Label>
    <Group><ListRow icon="wave.3.right" title="Apple Pay purchases" detail={model.preferences.autoLog ? 'On' : 'Off'} onPress={() => navigation.navigate('AutoLog')} /></Group>
    <Label>Home Screen widget</Label>
    <Card style={[s.row, { paddingVertical: 12 }]}><Badge icon="eye.slash.fill" /><T style={{ flex: 1 }}>Hide trip spend</T><Toggle accessibilityLabel="Hide widget spending" value={model.preferences.hideSpend} onValueChange={hideSpend => void model.attempt(() => model.updatePreferences({ hideSpend }))} /></Card>
    <T style={s.muted}>Long-press your Home Screen or Lock Screen, choose Edit &gt; Add Widget, then Pouchy. Use Edit Widget to pick a saved rate or a trip. Hiding trip spend keeps trip names but removes every amount. Lock Screen and large widgets are part of Pro. Rates are daily references; iOS decides exactly when widgets refresh.</T>
    {model.pro ? <Group><ListRow icon="sparkles" title="Manage Pro / restore" onPress={() => navigation.navigate('Pro')} /></Group>
      : <Press accessibilityRole="button" accessibilityLabel="Discover Pouchy Pro" onPress={() => { haptic('select'); navigation.navigate('Pro'); }}>
        <Hero style={[s.row, { padding: 18 }]}>
          <View style={{ flex: 1, gap: 4 }}><ProTag light /><T style={[s.heading, s.white]}>Pouchy Pro</T>
            <T style={[s.small, { color: 'rgba(255,255,255,0.8)' }]}>Unlimited trips, your world map, pacing and more. Buy once.</T></View>
          <Icon name="chevron.right" size={15} color="#fff" fallback={'\u203a'} />
        </Hero>
      </Press>}
    <Label>Your data</Label>
    <Group>
      <ListRow icon="square.and.arrow.up" title="Get a free copy of my data" onPress={() => void model.attempt(async () => {
        await shareTextFile('pouchy-data.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), records: await loadRecords(model.namespace), preferences: model.preferences }, null, 2), 'application/json');
      })} />
      <ListRow destructive icon="trash.fill" title={signedIn ? 'Delete account and data' : 'Erase guest data on this device'} onPress={() => setConfirmDelete(true)} />
    </Group>
    {confirmDelete && <Card><T>{signedIn ? 'Permanently delete your cloud account and its records, then erase this account on this device? Other offline devices clear on their next sign-in check. Apple reauthentication is required.' : 'Permanently erase guest trips, expenses, and preferences on this device? Export a copy first. This cannot be undone.'}</T>
      <Button destructive title="Permanently delete" loading={model.busy} onPress={() => void model.attempt(async () => {
        const namespace = model.namespace;
        await clearWidget();
        if (signedIn) await deleteAccount();
        await eraseNamespace(namespace); dropAllBackgrounds(); await model.reload(); setConfirmDelete(false);
      })} /><Button secondary title="Cancel" onPress={() => setConfirmDelete(false)} /></Card>}
    <Group>
      <ListRow icon="hand.raised.fill" title="Privacy policy" onPress={() => void model.attempt(async () => {
        const url = process.env.EXPO_PUBLIC_PRIVACY_URL;
        if (!url || !url.startsWith('https://')) throw new UserError('The privacy policy isn\u2019t available yet.');
        await Linking.openURL(url);
      })} />
      <ListRow icon="envelope.fill" title="Contact support" onPress={() => void model.attempt(async () => {
        const url = process.env.EXPO_PUBLIC_SUPPORT_URL;
        if (!url || !url.startsWith('https://')) throw new UserError('Support contact isn\u2019t available yet.');
        await Linking.openURL(url);
      })} />
    </Group>
    <T style={[s.muted, { textAlign: 'center' }]}>Pouchy 1.0.0. Rates: Frankfurter and underlying providers. No bank connections, location tracking or advertising.</T>
  </Page>;
}
