import type { AlertFrequency, Currency } from '../domain';
import { readPrefix, writeAtomic } from '../data/storage';
import { UserError } from '../errors';
import { accountConfigured, supabase } from './account';
import { requireTravelNative, travelNative } from '../../modules/travel-native';

export type { AlertFrequency };
// Alerts belong to this iPhone's push token, not an account, so they live outside the account namespaces.
const pairKey = (source: Currency, home: Currency) => `alerts/${source}/${home}`;
const DEVICE = 'alerts-device';
export const alertsAvailable = accountConfigured && !!travelNative;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function read(key: string) {
  return (await readPrefix(key)).find(row => row.key === key)?.value ?? null;
}
async function deviceToken() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // iOS never answers registration on some simulators and without network: don't hang the switch.
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new UserError('Couldn\u2019t reach Apple to set up alerts. Check your connection and try again.')), 15000); });
  try { return await Promise.race([requireTravelNative().pushToken(), timeout]); } finally { clearTimeout(timer); }
}
async function upsert(token: string, source: string, home: string, frequency: AlertFrequency, zone: string) {
  const { error } = await supabase().rpc('set_rate_alert', { p_token: token, p_source: source, p_home: home, p_frequency: frequency, p_time_zone: zone });
  if (error) throw error;
}
async function remove(token: string, pair?: { source: string; home: string }) {
  const { error } = await supabase().rpc('remove_rate_alerts', { p_token: token, p_source: pair?.source ?? null, p_home: pair?.home ?? null });
  if (error) throw error;
}

export async function listAlerts(): Promise<{ source: Currency; home: Currency; frequency: AlertFrequency }[]> {
  return (await readPrefix('alerts/')).map(row => {
    const [, source, home] = row.key.split('/');
    return { source: source as Currency, home: home as Currency, frequency: row.value as AlertFrequency };
  });
}
export async function alertFor(source: Currency, home: Currency): Promise<AlertFrequency | null> {
  const value = await read(pairKey(source, home));
  return value === 'daily' || value === 'weekly' ? value : null;
}
// APNs tokens can change (restores, reinstalls) and travellers change time zones: move every alert so they keep arriving at 9:00 local.
async function sync(token: string, zone: string) {
  const previous = JSON.parse(await read(DEVICE) ?? 'null') as { token: string; zone: string } | null;
  if (previous?.token === token && previous.zone === zone) return;
  for (const row of await readPrefix('alerts/')) {
    const [, source, home] = row.key.split('/');
    await upsert(token, source, home, row.value as AlertFrequency, zone);
  }
  if (previous && previous.token !== token) await remove(previous.token);
  await writeAtomic([{ key: DEVICE, value: JSON.stringify({ token, zone }) }]);
}
export async function setAlert(source: Currency, home: Currency, frequency: AlertFrequency | null) {
  if (frequency && !(await requireTravelNative().requestNotifications())) {
    throw new UserError('Notifications are off for Pouchy. Turn them on in iOS Settings > Notifications > Pouchy to get rate alerts.');
  }
  const token = await deviceToken();
  await sync(token, timeZone());
  if (frequency) await upsert(token, source, home, frequency, timeZone());
  else await remove(token, { source, home });
  await writeAtomic([{ key: pairKey(source, home), value: frequency }]);
}
export async function refreshAlerts() {
  if (!alertsAvailable || !(await readPrefix('alerts/')).length) return;
  await sync(await deviceToken(), timeZone());
}
// Part of erasing data: stop every alert for this device. Throws before anything is erased if the server can't be reached.
export async function clearAlerts() {
  const rows = await readPrefix('alerts');
  const device = JSON.parse(rows.find(row => row.key === DEVICE)?.value ?? 'null') as { token: string } | null;
  if (device && rows.some(row => row.key.startsWith('alerts/'))) {
    try { await remove(device.token); } catch { throw new UserError('Couldn\u2019t turn off rate alerts. Connect to the internet and try again. Nothing was erased.'); }
  }
  await writeAtomic(rows.map(row => ({ key: row.key, value: null })));
}
