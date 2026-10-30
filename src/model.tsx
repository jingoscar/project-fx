import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { canCreateTrip, prefsSchema, type Preferences, type RecordData } from './domain';
import { loadPreferences, loadRecords, patchPreferences, saveRecord } from './data/repository';
import { accountConfigured, supabase, sync, SyncConflict } from './services/account';
import { travelNative } from '../modules/travel-native';
import { report, subscribeIssues, type ErrorContext, type Issue } from './errors';

export type ActiveIssue = Issue & { retry?: () => void };
// Development builds only: EXPO_PUBLIC_DEV_PRO=1 unlocks Pro for testing. Release builds (__DEV__ false) ignore it.
export const devPro = __DEV__ && process.env.EXPO_PUBLIC_DEV_PRO === '1';
function useModel() {
  const [namespace, setNamespace] = useState('guest');
  const [records, setRecords] = useState<RecordData[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(prefsSchema.parse({}));
  const [ready, setReady] = useState(false);
  const [loadedNamespace, setLoadedNamespace] = useState<string | null>(null);
  const [error, setIssue] = useState<ActiveIssue | null>(null);
  const [busy, setBusy] = useState(false);
  const [pro, setPro] = useState(false);
  const [syncStatus, setSyncStatus] = useState('On this device');
  const [conflict, setConflict] = useState<SyncConflict | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo: RecordData | null } | null>(null);
  const namespaceRef = useRef(namespace);
  namespaceRef.current = namespace;
  // Single entry point for surfacing a failure: normalizes it, logs it for developers and shows a calm banner.
  const setError = useCallback((cause: unknown, context?: ErrorContext, retry?: () => void) => {
    const issue = report(cause, context);
    setIssue(issue ? { ...issue, retry } : null);
  }, []);
  const clearError = useCallback(() => setIssue(null), []);
  const reload = useCallback(async () => {
    const target = namespaceRef.current;
    const [next, prefs] = await Promise.all([loadRecords(target), loadPreferences(target)]);
    if (namespaceRef.current !== target) return;
    setRecords(next); setPreferences(prefs); setLoadedNamespace(target); setReady(true);
  }, []);
  const attempt = useCallback(async (action: () => Promise<void>, context?: ErrorContext) => {
    setBusy(true); setIssue(null);
    try { await action(); } catch (e) { setError(e, context); } finally { setBusy(false); }
  }, [setError]);
  const syncNow = useCallback(async () => {
    const target = namespaceRef.current;
    if (target === 'guest') return;
    setSyncStatus('Syncing...');
    try {
      await sync(target);
      if (target !== namespaceRef.current) return;
      await reload(); setSyncStatus('Synced'); setConflict(null);
    } catch (e) {
      if (target !== namespaceRef.current) return;
      const issue = report(e, 'sync');
      if (e instanceof SyncConflict) setConflict(e);
      // Connectivity trouble is expected while travelling: stay calm, keep the data local and retry later.
      if (issue && (issue.kind === 'offline' || issue.kind === 'timeout' || issue.kind === 'service')) {
        setSyncStatus(issue.kind === 'offline' ? 'Offline. Will sync later' : 'Sync paused. Will retry');
        return;
      }
      setSyncStatus('Needs attention');
      setIssue(issue ? { ...issue, retry: () => void syncNow() } : null);
    }
  }, [reload]);
  useEffect(() => {
    let active = true;
    setReady(false); setRecords([]); setIssue(null); setNotice(null);
    reload().then(() => { if (active) setReady(true); }).catch(e => { if (active) setError(e, 'storage', () => void reload()); });
    return () => { active = false; };
  }, [namespace, reload]);
  useEffect(() => {
    if (!accountConfigured) return;
    supabase().auth.getSession().then(({ data, error: e }) => {
      if (e) setError(e, 'auth');
      else if (data.session) setNamespace(data.session.user.id);
    }).catch(e => setError(e, 'auth'));
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      setNamespace(session?.user.id ?? 'guest');
      if (!session) setSyncStatus('On this device');
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (ready && namespace !== 'guest') void syncNow();
  }, [ready, namespace, syncNow]);
  useEffect(() => {
    const reconcile = () => {
      if (travelNative) travelNative.entitled().then(setPro).catch(e => report(e, 'purchase'));
    };
    reconcile();
    const purchaseListener = travelNative?.addListener('entitlementChanged', event => setPro(event.active));
    const listener = AppState.addEventListener('change', status => {
      if (accountConfigured) {
        if (status === 'active') supabase().auth.startAutoRefresh();
        else supabase().auth.stopAutoRefresh();
      }
      if (status === 'active') { reconcile(); void syncNow(); }
    });
    return () => { listener.remove(); purchaseListener?.remove(); };
  }, [syncNow]);
  const save = useCallback(async (record: RecordData) => {
    const next = await saveRecord(namespaceRef.current, record);
    await reload();
    setSyncStatus(namespaceRef.current === 'guest' ? 'Saved on this device' : 'Saved locally; sync pending');
    if (next.kind === 'expense') setNotice({
      text: next.deleted ? 'Expense deleted.' : 'Expense saved on this device.',
      undo: next.deleted || record.revision === 0 ? { ...next, deleted: !next.deleted } : null,
    });
  }, [reload]);
  const updatePreferences = useCallback(async (patch: Partial<Preferences>) => {
    const target = namespaceRef.current;
    const next = await patchPreferences(target, patch);
    if (target === namespaceRef.current) setPreferences(next);
  }, []);
  useEffect(() => subscribeIssues((issue, fatal) => { if (!fatal) setIssue(issue); }), []);
  const entitled = pro || devPro;
  return { namespace, records, preferences, ready: ready && loadedNamespace === namespace, error, setError, clearError, busy, pro: entitled, setPro, syncStatus, conflict,
    canCreateTrip: canCreateTrip(records, entitled),
    notice, setNotice, attempt, reload, save, updatePreferences, syncNow };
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
