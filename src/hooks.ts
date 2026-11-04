import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Currency, Rate } from './domain';
import { cachedRate, fetchRate } from './services/rates';
import { report } from './errors';

const CHECKING = 'Checking reference rate...';
const FRESH = 'Daily reference. Not a live card quote.';
// Every screen showing a pair picks up a rate another screen just fetched, so Rates' refresh also updates Convert.
const fetched = new Set<(rate: Rate, date?: string) => void>();
export function useRate(source: Currency, home: Currency, date?: string) {
  const [rate, setRate] = useState<Rate | null>(null);
  const [message, setMessage] = useState(CHECKING);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    let active = true;
    setRate(null); setMessage(CHECKING);
    (async () => {
      const cache = await cachedRate(source, home, date);
      if (!active) return;
      setRate(cache);
      if (cache && Date.now() - Date.parse(cache.fetchedAt) < 3600000 && revision === 0) {
        setMessage(cache.provider === 'Identity' ? 'Same currency.' : 'Saved daily reference.');
        return;
      }
      try {
        const fresh = await fetchRate(source, home, date);
        if (active) { setRate(fresh); setMessage(FRESH); }
        fetched.forEach(listener => listener(fresh, date));
      } catch (e) {
        const issue = report(e, 'rates');
        if (active && issue) setMessage(cache ? `${issue.title}. Using your saved rate from ${cache.date}.` : `${issue.title}. Enter a rate by hand to keep going.`);
      }
    })().catch(e => {
      const issue = report(e, 'storage');
      if (active) setMessage(issue ? `${issue.title}. ${issue.message}` : 'Rates are unavailable.');
    });
    return () => { active = false; };
  }, [source, home, date, revision]);
  useEffect(() => {
    const listener = (fresh: Rate, day?: string) => {
      if (fresh.source === source && fresh.home === home && day === date) { setRate(fresh); setMessage(FRESH); }
    };
    fetched.add(listener);
    return () => { fetched.delete(listener); };
  }, [source, home, date]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', status => { if (status === 'active') refresh(); });
    return () => listener.remove();
  }, [refresh]);
  return { rate: rate?.source === source && rate.home === home ? rate : null, message, loading: message === CHECKING, refresh };
}
