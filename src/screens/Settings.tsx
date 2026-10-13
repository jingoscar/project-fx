import React, { useState } from 'react';
import { Linking, Platform, Switch, View } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import { useModelContext } from '../model';
import { navigation } from '../navigation';
import { eraseNamespace, importGuest, loadRecords } from '../data/repository';
import { acceptRemote, accountConfigured, deleteAccount, signIn, supabase } from '../services/account';
import { shareTextFile } from '../services/export';
import { travelNative } from '../../modules/travel-native';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { Button, Card, Label, Page, T, Title, s } from '../ui';

export function SettingsScreen() {
  const model = useModelContext();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSignout, setConfirmSignout] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const signedIn = model.namespace !== 'guest';
  async function clearWidget() {
    if (travelNative) await travelNative.writeWidget(JSON.stringify({ version: 1, source: '', home: '', quote: 'Open PocketFX', rateDate: '', tripId: '', spend: null, updatedAt: new Date().toISOString() }));
  }
  return <Page><Title>Settings.</Title><Card><Label>{signedIn ? 'Apple account connected' : 'On this device'}</Label>
    <T style={s.subtitle}>{model.syncStatus}</T><T style={s.muted}>Start without an account. Apple sign-in adds optional cross-device sync.</T>
    {!signedIn && Platform.OS === 'ios' && accountConfigured
      ? <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN} buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK} cornerRadius={12} style={{ height: 48 }}
        onPress={() => void model.attempt(async () => { await signIn(); setConfirmImport(true); })} />
      : !signedIn && <T style={s.muted}>Apple sync needs an iOS build with your Supabase project configured. Local use is fully available.</T>}
    {signedIn && <><Button title="Sync now" loading={model.busy} onPress={() => void model.syncNow()} /><Button secondary title="Import this device's guest trips" onPress={() => setConfirmImport(true)} /><Button secondary title="Sign out" onPress={() => setConfirmSignout(true)} /></>}
  </Card>
    {confirmImport && signedIn && <Card><T>Add this device's guest trips to your Apple account? Guest originals remain on this device until you erase them.</T><Button title="Import and sync" onPress={() => void model.attempt(async () => { await importGuest(model.namespace); await model.reload(); setConfirmImport(false); await model.syncNow(); })} /><Button secondary title="Not now" onPress={() => setConfirmImport(false)} /></Card>}
    {confirmSignout && <Card><T>Sign out? Local account records remain protected in their own namespace. They are never uploaded to a different account. Sync or export first if changes are pending.</T><Button title="Sign out of this device" onPress={() => void model.attempt(async () => { await clearWidget(); const { error } = await supabase().auth.signOut({ scope: 'local' }); if (error) throw error; setConfirmSignout(false); })} /><Button secondary title="Cancel" onPress={() => setConfirmSignout(false)} /></Card>}
    {model.conflict && <Card><Title>Sync conflict.</Title><T style={s.muted}>Local version (export before replacing):</T><T selectable style={s.small}>{JSON.stringify(model.conflict.local, null, 2)}</T><T style={s.muted}>Other device:</T><T selectable style={s.small}>{JSON.stringify(model.conflict.remote, null, 2)}</T>
      <Button secondary title="Export local version" onPress={() => void model.attempt(() => shareTextFile('pocketfx-conflict.json', JSON.stringify(model.conflict!.local, null, 2), 'application/json'))} />
      <Button title="Use other device's version" onPress={() => void model.attempt(async () => { await acceptRemote(model.namespace, model.conflict!); await model.reload(); await model.syncNow(); })} />
      <T style={s.muted}>Replacing also discards later pending edits to this record. Export first to retain them.</T></Card>}
    <Label>Conversion defaults</Label><CurrencyPicker label="Home currency for new trips" value={model.preferences.home} onChange={home => void model.attempt(() => model.updatePreferences({ home }))} />
    <T style={s.muted}>Existing trips retain their home currency and historical totals. Fee settings are in Convert &gt; Rate details.</T>
    <Label>Home Screen widget</Label><View style={s.row}><T style={{ flex: 1 }}>Hide trip spend</T><Switch accessibilityLabel="Hide widget spending" value={model.preferences.hideSpend} onValueChange={hideSpend => void model.attempt(() => model.updatePreferences({ hideSpend }))} /></View>
    <T style={s.muted}>Long-press your iPhone Home Screen, choose Edit &gt; Add Widget, then PocketFX. Rates are daily references, refreshed when you open the app; iOS controls widget updates.</T>
    <Button secondary title={model.pro ? 'Manage Pro / restore' : 'Discover PocketFX Pro'} onPress={() => navigation.navigate('Pro')} />
    <Label>Your data</Label>
    <Button secondary title="Get a free copy of my data" onPress={() => void model.attempt(async () => {
      await shareTextFile('pocketfx-data.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), records: await loadRecords(model.namespace), preferences: model.preferences }, null, 2), 'application/json');
    })} />
    <Button secondary title={signedIn ? 'Delete account and data' : 'Erase guest data on this device'} onPress={() => setConfirmDelete(true)} />
    {confirmDelete && <Card><T>{signedIn ? 'Permanently delete your cloud account and its records, then erase this account on this device? Other offline devices clear on their next sign-in check. Apple reauthentication is required.' : 'Permanently erase guest trips, expenses, and preferences on this device? Export a copy first. This cannot be undone.'}</T>
      <Button title="Permanently delete" loading={model.busy} onPress={() => void model.attempt(async () => {
        const namespace = model.namespace;
        await clearWidget();
        if (signedIn) await deleteAccount();
        await eraseNamespace(namespace); await model.reload(); setConfirmDelete(false);
      })} /><Button secondary title="Cancel" onPress={() => setConfirmDelete(false)} /></Card>}
    <Button secondary title="Privacy policy" onPress={() => void model.attempt(async () => {
      const url = process.env.EXPO_PUBLIC_PRIVACY_URL;
      if (!url || !url.startsWith('https://')) throw new Error('The privacy-policy URL must be configured before release.');
      await Linking.openURL(url);
    })} />
    <Button secondary title="Contact support" onPress={() => void model.attempt(async () => {
      const url = process.env.EXPO_PUBLIC_SUPPORT_URL;
      if (!url || !url.startsWith('https://')) throw new Error('The support URL must be configured before release.');
      await Linking.openURL(url);
    })} />
    <T style={s.muted}>PocketFX 1.0.0. Rates: Frankfurter and underlying providers. No bank connections, location tracking or advertising.</T>
  </Page>;
}
