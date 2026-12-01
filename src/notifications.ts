import { z } from 'zod';
import { randomUUID } from 'expo-crypto';
import { readPrefix, writeAtomic } from './data/storage';
import { subscribeReports, toIssue, type ErrorContext, type Issue } from './errors';
import { travelNative } from '../modules/travel-native';

const KEY = 'notification-history';
export const HISTORY_LIMIT = 100;
export const HISTORY_AGE = 7 * 24 * 60 * 60 * 1000;
export function diagnosticPolicy(development: boolean, channel: string | undefined, nativeAllowed: boolean) {
  return channel !== 'app-store' && (development || (channel === 'internal' && nativeAllowed));
}
export const diagnosticsEnabled = diagnosticPolicy(typeof __DEV__ !== 'undefined' && __DEV__,
  process.env.EXPO_PUBLIC_RELEASE_CHANNEL, travelNative?.diagnosticsAllowed === true);

const categorySchema = z.enum(['account', 'sync', 'wallet', 'expense', 'rates', 'purchase', 'diagnostic']);
const entrySchema = z.object({
  id: z.string().max(250), scope: z.string().max(100), category: categorySchema,
  title: z.string().max(160), message: z.string().max(1000), severity: z.enum(['info', 'warning', 'error']),
  createdAt: z.number().finite(), updatedAt: z.number().finite(), read: z.boolean(), count: z.number().int().positive(),
  reference: z.string().max(80).optional(), context: z.string().max(40).optional(), dedupe: z.string().max(250).optional(),
});
const sessionSchema = z.object({ namespace: z.string().nullable(), guestWarning: z.boolean(), expectedSignOut: z.boolean() });
const historySchema = z.object({
  version: z.literal(1), entries: z.array(entrySchema), clearedAt: z.number().finite(), session: sessionSchema,
});
export type NotificationEntry = z.infer<typeof entrySchema>;
type History = z.infer<typeof historySchema>;
type NewNotification = Pick<NotificationEntry, 'category' | 'title' | 'message'> &
  Partial<Pick<NotificationEntry, 'id' | 'scope' | 'severity' | 'reference' | 'context' | 'dedupe' | 'createdAt'>>;
const empty = (): History => ({ version: 1, entries: [], clearedAt: 0,
  session: { namespace: null, guestWarning: false, expectedSignOut: false } });
let history = empty();
let snapshot = { ...history, ready: false, error: null as Issue | null };
let loading: Promise<void> | null = null;
let writing = Promise.resolve();
const listeners = new Set<() => void>();
let reportsInstalled = false;
export function installNotificationHistory() {
  if (!reportsInstalled) { subscribeReports(recordReportedIssue); reportsInstalled = true; }
  void loadNotifications();
}
export const notificationSnapshot = () => snapshot;
export const subscribeNotifications = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
function emit(error: Issue | null = null) {
  snapshot = { ...history, ready: snapshot.ready, error };
  listeners.forEach(listener => listener());
}
export function retainNotifications(entries: NotificationEntry[], now: number, diagnostics: boolean) {
  return entries.filter(entry => entry.updatedAt > now - HISTORY_AGE && entry.createdAt <= now &&
    entry.severity === 'error' && entry.title !== 'Account session event' &&
    (diagnostics || entry.category !== 'diagnostic'))
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, HISTORY_LIMIT);
}
function storageFailure(error: unknown) {
  const issue = toIssue(error, 'storage');
  emit(issue && { ...issue, title: 'Notification history unavailable', message: 'History could not be saved or loaded. Your trip and expense records are separate. Open Notifications to retry.' });
}
async function load() {
  if (snapshot.ready) return;
  if (!loading) loading = (async () => {
    const saved = (await readPrefix(KEY)).find(row => row.key === KEY)?.value;
    history = saved ? historySchema.parse(JSON.parse(saved)) : empty();
    history.entries = retainNotifications(history.entries, Date.now(), diagnosticsEnabled);
    // Purge routine legacy events and diagnostics disallowed by this build.
    await writeAtomic([{ key: KEY, value: JSON.stringify(history) }]);
    snapshot = { ...history, ready: true, error: null };
    emit();
  })().finally(() => { loading = null; });
  await loading;
}
function update(change: (current: History) => History): Promise<boolean> {
  const operation = writing.then(async () => {
    await load();
    history = change(history);
    history.entries = retainNotifications(history.entries, Date.now(), diagnosticsEnabled);
    emit();
    await writeAtomic([{ key: KEY, value: JSON.stringify(history) }]);
    emit();
  });
  writing = operation.catch(storageFailure);
  return operation.then(() => true, () => false);
}
export const loadNotifications = () => update(current => current);
// The account that was open when the app last ran, for the one-time move to the stored sign-in marker.
export async function lastSessionNamespace() {
  await loadNotifications();
  return history.session.namespace;
}
export const markNotificationsRead = (scope: string, id?: string) => update(current => ({ ...current,
  entries: current.entries.map(entry => (entry.scope === 'device' || entry.scope === scope) && (!id || id === entry.id) ? { ...entry, read: true } : entry),
}));
export const clearNotifications = (scope: string) => update(current => ({ ...current, clearedAt: Date.now(),
  entries: current.entries.filter(entry => entry.scope !== 'device' && entry.scope !== scope),
}));
export const eraseAccountNotifications = (scope: string) => update(current => ({ ...current,
  entries: current.entries.filter(entry => entry.scope !== scope),
}));
export const setExpectedSignOut = (expectedSignOut: boolean) => update(current => ({
  ...current, session: { ...current.session, expectedSignOut },
}));
function append(current: History, input: NewNotification): History {
  if (input.severity !== 'error' || input.title === 'Account session event' || (input.category === 'diagnostic' && !diagnosticsEnabled)) return current;
  const now = Date.now();
  if (input.createdAt !== undefined && (input.createdAt <= current.clearedAt || input.createdAt < now - HISTORY_AGE)) return current;
  if (input.id && current.entries.some(entry => entry.id === input.id)) return current;
  const scope = input.scope ?? 'device';
  const previous = input.dedupe && current.entries.find(entry => entry.dedupe === input.dedupe && entry.scope === scope && now - entry.updatedAt < 60_000);
  if (previous) return { ...current, entries: current.entries.map(entry => entry === previous
    ? { ...entry, updatedAt: now, read: false, count: entry.count + 1 } : entry) };
  const entry = entrySchema.parse({ ...input, id: input.id ?? randomUUID(), scope, severity: input.severity ?? 'info',
    createdAt: input.createdAt ?? now, updatedAt: input.createdAt ?? now, read: false, count: 1 });
  return { ...current, entries: [entry, ...current.entries] };
}
export function notify(input: NewNotification) {
  if (input.severity !== 'error' || input.title === 'Account session event' || (input.category === 'diagnostic' && !diagnosticsEnabled)) return Promise.resolve(true);
  return update(current => append(current, input));
}
// Only reference codes and controlled labels enter diagnostics, never raw errors, stacks, tokens or financial inputs.
export function recordDiagnostic(issue: Issue, context: ErrorContext) {
  if (!diagnosticsEnabled || issue.kind === 'input') return;
  void notify({ category: 'diagnostic', title: issue.title, message: issue.message,
    severity: 'error', reference: issue.code, context, dedupe: `diagnostic:${issue.code}`,
    scope: 'device' });
}
export function recordReportedIssue(issue: Issue, context: ErrorContext) {
  recordDiagnostic(issue, context);
  if (context === 'auth' || context === 'purchase') void notify({
    category: context === 'auth' ? 'account' : 'purchase', title: issue.title, message: issue.message,
    severity: 'error', reference: issue.code, dedupe: `${context}:${issue.code}`,
  });
}
export function observeAccount(namespace: string, _event: string) {
  return update(current => {
    const previous = current.session;
    const lost = namespace === 'guest' && previous.namespace !== null && previous.namespace !== 'guest';
    const unexpected = lost && !previous.expectedSignOut;
    return { ...current, session: { namespace, expectedSignOut: namespace === previous.namespace && namespace !== 'guest' && previous.expectedSignOut,
      guestWarning: namespace === 'guest' && (unexpected || (!lost && previous.guestWarning)) } };
  });
}
