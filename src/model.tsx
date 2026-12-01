import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { canCreateTrip, convert, dayBefore, localDate, type Currency, type Expense, type Preferences, type RecordData, type Trip } from './domain';
import { GUEST, ledgerSnapshot, migrateAccount, openLedger, patchPreferences, saveRecord, storedAccount, subscribeLedger, toggleFavorite } from './data/repository';
import { SessionEnded, accountConfigured, deleteAccount as deleteRemoteAccount, dropRevokedSession, refreshRevoked, signOut as signOutAccount,
  supabase, sync, syncing } from './services/account';
import { cachedRate, fetchRate } from './services/rates';
import { inboxSchema, walletDraft, walletTrip } from './autolog';
import { travelNative } from '../modules/travel-native';
import { report, subscribeIssues, UserError, type ErrorContext, type Issue } from './errors';
import { lastSessionNamespace, notify, observeAccount } from './notifications';
import { reminderPlan } from './piggy';
import { useNotifications } from './useNotifications';
import { widgetSnapshot, widgetSources } from './widget';

export type ActiveIssue = Issue & { retry?: () => void };
// Development builds only: EXPO_PUBLIC_DEV_PRO=1 unlocks Pro for testing. Release builds (__DEV__ false) ignore it.
export const devPro = __DEV__ && process.env.EXPO_PUBLIC_DEV_PRO === '1';
const SIGN_IN_TO_SAVE = 'Sign in with Apple to keep trips and expenses.';
async function withRate(expense: Expense, home: Currency): Promise<Expense> {
  const day = expense.date === localDate() ? undefined : expense.date;
  const rate = await fetchRate(expense.currency, home, day).catch(e => { report(e, 'rates'); return cachedRate(expense.currency, home, day); });
  return rate ? { ...expense, rate, fee: '0', homeAmount: convert(expense.amount, expense.currency, home, rate) } : expense;
}
const signedInTo = () => {
  const { namespace, loaded } = ledgerSnapshot();
  return namespace !== GUEST && loaded ? namespace : null;
};
function useModel() {
  const notifications = useNotifications();
  // Records and preferences come straight from the ledger store, which only changes after a save commits.
  const ledger = useSyncExternalStore(subscribeLedger, ledgerSnapshot);
  const { namespace, records, preferences } = ledger;
  const signedIn = namespace !== GUEST;
  const [started, setStarted] = useState(false);
  const ready = started && ledger.loaded;
  const [error, setIssue] = useState<ActiveIssue | null>(null);
  const [pro, setPro] = useState(false);
  const [entitlementReady, setEntitlementReady] = useState(!travelNative || devPro);
  const [entitlementError, setEntitlementError] = useState<Issue | null>(null);
  const entitlementVersion = useRef(0);
  const entitled = pro || devPro;
  // Everyday is Pro. Until the entitlement is confirmed, no-trip Apple Pay purchases wait in the native inbox.
  const everydayOpen = useRef(false);
  everydayOpen.current = entitlementReady && entitled;
  const announcedWaiting = useRef(new Set<string>());
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'offline' | 'paused' | 'signin' | 'attention'>('idle');
  const [notice, setNotice] = useState<{ text: string; undo: RecordData | null } | null>(null);
  // Single entry point for surfacing a failure: normalizes it, logs it for developers and shows a calm banner.
  const setError = useCallback((cause: unknown, context?: ErrorContext, retry?: () => void) => {
    const issue = report(cause, context);
    setIssue(issue ? { ...issue, retry } : null);
  }, []);
  const clearError = useCallback(() => setIssue(null), []);
  const attempt = useCallback(async (action: () => Promise<void>, context?: ErrorContext) => {
    setIssue(null);
    try { await action(); } catch (e) { setError(e, context); }
  }, [setError]);

  // Who is signed in is the stored marker, never the auth session: an expired token offline keeps you in your records.
  const open = useCallback(async () => {
    await migrateAccount(await lastSessionNamespace());
    const account = await storedAccount();
    await openLedger(account ?? GUEST);
    void observeAccount(account ?? GUEST, 'OPEN');
    setStarted(true);
  }, []);
  useEffect(() => { void open().catch(e => setError(e, 'storage', () => void attempt(open, 'storage'))); }, []);
  const reload = useCallback(async () => { await openLedger(ledgerSnapshot().namespace); }, []);

  // Another device signed in to this account: the one-device rule erases it here and returns to Convert.
  const ending = useRef(false);
  const endRevoked = useCallback(async (account: string) => {
    if (ending.current || ledgerSnapshot().namespace !== account) return;
    ending.current = true;
    try {
      await dropRevokedSession(account);
      await observeAccount(GUEST, 'REVOKED');
      setSyncState('idle');
      setNotice({ text: 'Signed out: your account signed in on another iPhone. Sign in again to use it here.', undo: null });
    } catch (e) { setError(e, 'storage'); } finally { ending.current = false; }
  }, [setError]);
  const syncNow = useCallback(async () => {
    const target = signedInTo();
    if (!target || !accountConfigured) return;
    setSyncState('syncing');
    try {
      await sync(target);
      if (signedInTo() === target) setSyncState('synced');
    } catch (e) {
      if (signedInTo() !== target) return;
      if (e instanceof SessionEnded) {
        if (e.reason === 'revoked') await endRevoked(target);
        else setSyncState('signin');
        return;
      }
      const issue = report(e, 'sync');
      // Connectivity trouble is expected while travelling: stay calm, keep the data local and retry later.
      if (issue && (issue.kind === 'offline' || issue.kind === 'timeout' || issue.kind === 'service')) {
        setSyncState(issue.kind === 'offline' ? 'offline' : 'paused');
        return;
      }
      if (issue) void notify({ scope: target, category: 'sync', title: issue.title, message: issue.message,
        severity: 'error', reference: issue.code, dedupe: `sync:${issue.code}` });
      setSyncState('attention');
      setIssue(issue ? { ...issue, retry: () => void syncNow() } : null);
    }
  }, [endRevoked]);
  useEffect(() => { if (ready && signedIn) void syncNow(); }, [ready, signedIn, namespace, syncNow]);
  useEffect(() => {
    if (!accountConfigured) return;
    const { data } = supabase().auth.onAuthStateChange(event => {
      // Deferred: auth callbacks must not start other auth calls while the client is still notifying.
      setTimeout(() => {
        const account = signedInTo();
        if (!account || syncing(account) && event !== 'SIGNED_OUT') return;
        if (event === 'SIGNED_OUT') {
          // Our own sign-out erases the account itself; only an unexpected one is handled here.
          if (ending.current || ledgerSnapshot().namespace !== account) return;
          if (refreshRevoked()) void endRevoked(account);
          else setSyncState('signin');
        } else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') void syncNow();
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [endRevoked, syncNow]);

  // Callers that arrive mid-import (a notification tap racing app activation) wait on the same run.
  const importing = useRef<Promise<void> | null>(null);
  const [importingWallet, setImportingWallet] = useState(false);
  const [importFailure, setImportFailure] = useState<{ namespace: string; issue: Issue | null } | null>(null);
  const importError = importFailure?.namespace === namespace ? importFailure.issue : null;
  // Apple Pay purchases are records, so they wait in the native inbox until someone is signed in.
  const importWallet = useCallback(() => {
    const native = travelNative;
    const target = signedInTo();
    if (!native || !target) return Promise.resolve();
    return importing.current ??= (async () => {
      setImportingWallet(true); setImportFailure(null);
      const inbox = await native.readInbox();
      if (!inbox.length) return;
      const { records: current, preferences: prefs } = ledgerSnapshot();
      const known = new Set(current.map(r => r.id));
      let logged = 0;
      const unread: string[] = [];
      const waiting = new Set<string>();
      for (const item of inbox) {
        const entry = inboxSchema.safeParse((() => { try { return JSON.parse(item.json); } catch { return null; } })());
        if (entry.success && known.has(entry.data.id.toLowerCase())) continue;
        const draft = entry.success ? walletDraft(entry.data, current, prefs) : null;
        if (draft && draft.expense.tripId === null && !everydayOpen.current) { waiting.add(item.id); continue; }
        if (draft) {
          const saved = await saveRecord(target, await withRate(draft.expense, draft.home));
          known.add(saved.id);
          logged++;
        }
        else unread.push(entry.success ? `\u201c${entry.data.amount}\u201d` : 'a purchase');
      }
      await native.clearInbox(inbox.map(item => item.id).filter(id => !waiting.has(id)));
      if (unread.length) void notify({ scope: target, category: 'wallet', title: 'Some purchases need attention',
        message: `${unread.length} ${unread.length === 1 ? 'purchase could' : 'purchases could'} not be read. Add them by hand.`, severity: 'error' });
      if (signedInTo() !== target) return;
      // The Shortcut already said "Logged", so an amount we can't read must never vanish silently.
      const missed = unread.length ? ` Couldn\u2019t read ${unread.join(', ')}. Add ${unread.length === 1 ? 'it' : 'them'} by hand.` : '';
      // Said once per purchase, not on every foreground, while it waits for a trip or Pro.
      const fresh = [...waiting].filter(id => !announcedWaiting.current.has(id));
      fresh.forEach(id => announcedWaiting.current.add(id));
      const held = fresh.length ? ` ${waiting.size === 1 ? 'An Apple Pay purchase is' : `${waiting.size} Apple Pay purchases are`} waiting: there is no trip covering ${waiting.size === 1 ? 'it' : 'them'}, and Everyday is part of Pro.` : '';
      if (!logged) { if (missed || held) setNotice({ text: (missed + held).trim(), undo: null }); return; }
      setNotice({ text: (logged === 1 ? 'Logged an Apple Pay purchase. Check it when you can.' : `Logged ${logged} Apple Pay purchases. Check them when you can.`) + missed + held, undo: null });
      void syncNow();
    })().catch(e => {
      const issue = report(e, 'storage');
      setImportFailure({ namespace: target, issue });
      void notify({ scope: target, category: 'wallet', title: 'Apple Pay import paused',
        message: 'Queued purchases remain on this device. Retry the import from your ledger.', severity: 'error', reference: issue?.code, dedupe: 'wallet-import-failure' });
      throw e;
    }).finally(() => { importing.current = null; setImportingWallet(false); });
  }, [syncNow]);
  useEffect(() => {
    if (!ready) return;
    travelNative?.setAutoLog(signedIn && preferences.autoLog).catch(e => setError(e, 'storage',
      () => void attempt(async () => { await travelNative?.setAutoLog(signedIn && preferences.autoLog); }, 'storage')));
    void importWallet().catch(() => { /* importError is shown on the ledger. */ });
  }, [ready, signedIn, namespace, preferences.autoLog, importWallet, setError, attempt]);
  // Unlocking Everyday (purchase, restore or entitlement check finishing) releases purchases held for it.
  useEffect(() => {
    if (everydayOpen.current && ready) void importWallet().catch(() => { /* importError is shown on the ledger. */ });
  }, [pro, entitlementReady, importWallet]);
  const updatePro = useCallback((active: boolean) => {
    entitlementVersion.current++;
    setPro(active); setEntitlementReady(true); setEntitlementError(null);
  }, []);
  const reconcilePro = useCallback(async () => {
    if (!travelNative) return;
    const version = ++entitlementVersion.current;
    setEntitlementError(null);
    try {
      const active = await travelNative.entitled();
      if (version === entitlementVersion.current) updatePro(active);
    } catch (e) {
      const issue = report(e, 'purchase');
      if (version === entitlementVersion.current) setEntitlementError(issue);
    }
  }, [updatePro]);
  const [foregrounds, setForegrounds] = useState(0);
  useEffect(() => {
    void reconcilePro();
    const purchaseListener = travelNative?.addListener('entitlementChanged', event => updatePro(event.active));
    const listener = AppState.addEventListener('change', status => {
      if (accountConfigured) {
        if (status === 'active') supabase().auth.startAutoRefresh();
        else supabase().auth.stopAutoRefresh();
      }
      if (status === 'active') {
        setForegrounds(n => n + 1);
        void reconcilePro();
        if (signedInTo()) { void syncNow(); void importWallet().catch(() => { /* importError is shown on the ledger. */ }); }
      }
    });
    return () => { listener.remove(); purchaseListener?.remove(); };
  }, [syncNow, importWallet, reconcilePro, updatePro]);
  // Piggybank reminders follow the records in view: topped up on every open and cleared while signed out or locked.
  useEffect(() => {
    if (!travelNative?.scheduleReminders || !ready || !entitlementReady) return;
    const plan = entitled && signedIn ? reminderPlan(records, new Date()) : [];
    travelNative.scheduleReminders(JSON.stringify(plan)).catch(e => report(e, 'storage'));
  }, [records, entitled, signedIn, entitlementReady, ready, foregrounds]);
  // The widget mirrors the ledger from here, whichever screen is open, and only once Pro is known, so it never
  // shows a Pro owner the locked state. Screens that fetch fresh rates call refreshWidget to pass them on.
  const [widgetTick, setWidgetTick] = useState(0);
  const refreshWidget = useCallback(() => setWidgetTick(n => n + 1), []);
  useEffect(() => {
    const native = travelNative;
    if (!native || !ready || !entitlementReady) return;
    let active = true;
    const trip = records.find((r): r is Trip => r.kind === 'trip' && r.id === preferences.activeTrip && !r.deleted);
    const home = trip ? trip.home : preferences.home;
    const source = preferences.source ?? home;
    Promise.all(widgetSources(source, home, preferences.favorites).map(async code => {
      const rate = await cachedRate(code, home);
      return [rate, rate ? await cachedRate(code, home, dayBefore(rate.date)) : null] as const;
    }))
      .then(found => active ? native.writeWidget(JSON.stringify(widgetSnapshot({ records, preferences, pro: entitled, signedIn, source, home,
        rates: found.map(([rate]) => rate), previous: found.map(([, before]) => before) }))) : undefined)
      .catch(e => report(e, 'app'));
    return () => { active = false; };
  }, [ready, entitlementReady, entitled, signedIn, records, preferences, widgetTick]);

  const save = useCallback(async (record: RecordData, patch?: Partial<Preferences>) => {
    const target = signedInTo();
    if (!target) throw new UserError(ledgerSnapshot().namespace === GUEST ? SIGN_IN_TO_SAVE : 'Your records are still opening. Try again in a moment.');
    const next = await saveRecord(target, record, patch);
    if (signedInTo() !== target) return;
    if (syncState !== 'signin') setSyncState('idle');
    if (next.kind === 'expense') {
      setNotice({ text: next.deleted ? 'Expense deleted.' : 'Expense saved.',
        undo: next.deleted || record.revision === 0 ? { ...next, deleted: !next.deleted } : null });
    }
  }, [syncState]);
  const updatePreferences = useCallback(async (patch: Partial<Preferences>) => {
    await patchPreferences(ledgerSnapshot().namespace, patch);
  }, []);
  const toggleFavourite = useCallback(async (code: Currency) => {
    await toggleFavorite(ledgerSnapshot().namespace, code);
  }, []);
  // Imports first so a just-tapped purchase is on disk, then shows the ledger it landed in.
  const showLogged = useCallback(async (id: string | null) => {
    const target = signedInTo();
    if (!target) return;
    let failed: { cause: unknown } | undefined;
    // The importer reports failures; a different queued purchase must not block this saved one.
    try { await importWallet(); } catch (cause) { failed = { cause }; }
    if (signedInTo() !== target) throw new UserError('Your account changed. Open the notification again.');
    const { records: all, preferences: prefs } = ledgerSnapshot();
    const expense = all.find((r): r is Expense => r.kind === 'expense' && !r.deleted && r.id === id);
    if (!expense && failed) throw failed.cause;
    const tripId = expense ? expense.tripId : walletTrip(all, prefs, localDate())?.id ?? null;
    const trip = all.find(r => r.kind === 'trip' && !r.deleted && r.id === tripId);
    if (!trip && !everydayOpen.current) return;
    await updatePreferences(trip ? { ledger: 'trip', activeTrip: trip.id } : { ledger: 'everyday' });
  }, [importWallet, updatePreferences]);
  const signOut = useCallback(async () => {
    const account = signedInTo();
    if (!account) return;
    ending.current = true;
    try { await signOutAccount(account); } finally { ending.current = false; }
    await observeAccount(GUEST, 'SIGNED_OUT');
    setSyncState('idle');
  }, []);
  const deleteAccount = useCallback(async () => {
    const account = signedInTo();
    if (!account) return;
    ending.current = true;
    try { await deleteRemoteAccount(account); } finally { ending.current = false; }
    await observeAccount(GUEST, 'SIGNED_OUT');
    setSyncState('idle');
  }, []);
  // Called by the sign-in button once the account is open.
  const signedInNow = useCallback(async (account: string) => {
    await observeAccount(account, 'SIGNED_IN');
    setSyncState('idle');
    await syncNow();
  }, [syncNow]);
  useEffect(() => subscribeIssues((issue, fatal) => { if (!fatal) setIssue(issue); }), []);
  const syncStatus = !signedIn ? 'Not signed in'
    : syncState === 'syncing' ? 'Syncing...'
      : syncState === 'signin' ? 'Sign in again to sync'
        : syncState === 'offline' ? 'Offline. Will sync later'
          : syncState === 'paused' ? 'Sync paused. Will retry'
            : syncState === 'attention' ? 'Needs attention'
              : ledger.pending ? `Saved on this iPhone. ${ledger.pending} ${ledger.pending === 1 ? 'change' : 'changes'} to sync`
                : syncState === 'synced' ? 'Synced' : 'Up to date on this iPhone';
  return { namespace, signedIn, records, preferences, ready, pending: ledger.pending, error, setError, clearError, pro: entitled, setPro: updatePro,
    entitlementReady, entitlementError, reconcilePro, syncStatus, notifications,
    guestWarning: !signedIn && notifications.session.guestWarning,
    canCreateTrip: signedIn && entitlementReady && canCreateTrip(records, entitled),
    everyday: (!entitlementReady ? 'checking' : entitled ? 'open' : 'locked') as 'checking' | 'open' | 'locked',
    notice, setNotice, attempt, reload, save, updatePreferences, toggleFavourite, syncNow, showLogged, importingWallet, importError, importWallet,
    refreshWidget, signOut, deleteAccount, signedInNow };
}
const Context = createContext<ReturnType<typeof useModel> | null>(null);
export function ModelProvider({ children }: { children: React.ReactNode }) {
  return <Context.Provider value={useModel()}>{children}</Context.Provider>;
}
export function useModelContext() {
  const model = useContext(Context);
  if (!model) throw new Error('ModelProvider is required.');
  return model;
}
