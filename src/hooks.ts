import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Currency, Rate } from './domain';
import { cachedRate, fetchRate } from './services/rates';
import { errorText } from './model';

export function useRate(source: Currency, home: Currency, date?: string) {
  const [rate, setRate] = useState<Rate | null>(null);
  const [message, setMessage] = useState('Checking reference rate...');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    let active = true;
    setRate(null); setMessage('Checking reference rate...');
    (async () => {
      const cache = await cachedRate(source, home, date);
      if (!active) return;
      setRate(cache);
      if (cache && Date.now() - Date.parse(cache.fetchedAt) < 3600000 && revision === 0) {
        setMessage(cache.provider === 'Identity' ? 'Same currency. No FX fee.' : 'Saved daily reference.');
        return;
      }
      try {
        const fresh = await fetchRate(source, home, date);
        if (active) { setRate(fresh); setMessage('Daily reference. Not a live card quote.'); }
      } catch (e) {
        if (active) setMessage(`${cache ? 'Using saved rate. ' : 'No rate. '}${errorText(e)}`);
      }
    })().catch(e => { if (active) setMessage(errorText(e)); });
    return () => { active = false; };
  }, [source, home, date, revision]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', status => { if (status === 'active') refresh(); });
    return () => listener.remove();
  }, [refresh]);
  return { rate: rate?.source === source && rate.home === home ? rate : null, message, refresh };
}
