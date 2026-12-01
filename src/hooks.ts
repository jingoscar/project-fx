import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { dayBefore, rateTrend, type Currency, type Rate } from './domain';
import { cachedRate, fetchRate } from './services/rates';
import { report, type Issue } from './errors';

const CHECKING = 'Checking reference rate...';
const FRESH = 'Daily reference. Not a live card quote.';
// Every screen showing a pair picks up a rate another screen just fetched, so Rates' refresh also updates Convert.
const fetched = new Set<(rate: Rate, date?: string) => void>();
export function useRate(source: Currency, home: Currency, date?: string) {
  const key = `${source}/${home}/${date ?? 'latest'}`;
  const [state, setState] = useState<{ key: string; rate: Rate | null; loading: boolean; message: string; issue: Issue | null }>({
    key, rate: null, loading: true, message: CHECKING, issue: null,
  });
  const [request, setRequest] = useState({ revision: 0, force: false });
  const refresh = useCallback(() => setRequest(r => ({ revision: r.revision + 1, force: true })), []);
  useEffect(() => {
    let active = true;
    setState(previous => ({ key, rate: previous.key === key ? previous.rate : null, loading: true, message: CHECKING, issue: null }));
    (async () => {
      const cache = await cachedRate(source, home, date);
      if (!active) return;
      setState(previous => ({ ...previous, rate: cache }));
      if (cache && (cache.provider === 'Identity' || !request.force && Date.now() - Date.parse(cache.fetchedAt) < 3600000)) {
        setState({ key, rate: cache, loading: false, message: cache.provider === 'Identity' ? 'Same currency.' : `Saved daily reference for ${cache.date}.`, issue: null });
        return;
      }
      try {
        const fresh = await fetchRate(source, home, date);
        if (active) {
          setState({ key, rate: fresh, loading: false, message: FRESH, issue: null });
          fetched.forEach(listener => listener(fresh, date));
        }
      } catch (e) {
        const issue = report(e, 'rates');
        if (active) setState({ key, rate: cache, loading: false, issue,
          message: cache ? `${issue?.title ?? 'Refresh cancelled'}. Using your saved rate from ${cache.date}.` : `${issue?.title ?? 'Refresh cancelled'}. Enter a rate by hand to keep going.` });
      }
    })().catch(e => {
      const issue = report(e, 'storage');
      if (active) setState(previous => ({ ...previous, loading: false, issue, message: issue ? `${issue.title}. ${issue.message}` : 'Rates are unavailable.' }));
    });
    return () => { active = false; };
  }, [key, request]);
  useEffect(() => {
    const listener = (fresh: Rate, day?: string) => {
      if (fresh.source === source && fresh.home === home && day === date) {
        setState({ key, rate: fresh, loading: false, message: FRESH, issue: null });
      }
    };
    fetched.add(listener);
    return () => { fetched.delete(listener); };
  }, [source, home, date]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') setRequest(r => ({ revision: r.revision + 1, force: false }));
    });
    return () => listener.remove();
  }, [refresh]);
  return { ...(state.key === key ? state : { key, rate: null, loading: true, message: CHECKING, issue: null }), refresh };
}
const previousRates = new Map<string, Promise<Rate>>();
// Up or down since the previous published rate. Past rates never change, so each is fetched once and shared.
export function useTrend(rate: Rate | null) {
  const [previous, setPrevious] = useState<Rate | null>(null);
  const comparable = rate && rate.provider !== 'Manual' && rate.provider !== 'Identity' ? rate : null;
  const source = comparable?.source;
  const home = comparable?.home;
  const day = comparable ? dayBefore(comparable.date) : null;
  useEffect(() => {
    setPrevious(null);
    if (!source || !home || !day) return;
    let active = true;
    const id = `${source}/${home}/${day}`;
    if (!previousRates.has(id)) {
      previousRates.set(id, cachedRate(source, home, day).then(saved => saved ?? fetchRate(source, home, day))
        .catch(e => { previousRates.delete(id); throw e; }));
    }
    previousRates.get(id)!.then(found => { if (active) setPrevious(found); }).catch(e => report(e, 'rates'));
    return () => { active = false; };
  }, [source, home, day]);
  return rateTrend(comparable, previous);
}
