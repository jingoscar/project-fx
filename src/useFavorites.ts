import { useRef, useState } from 'react';
import { currencyCodes, type Currency } from './domain';
import { useModelContext } from './model';
import { report, type Issue } from './errors';

export function useFavorites() {
  const model = useModelContext();
  const running = useRef(new Set<Currency>());
  const [draft, setDraft] = useState<Partial<Record<Currency, boolean>>>({});
  const [error, setError] = useState<Issue | null>(null);
  const favorites = [...model.preferences.favorites, ...currencyCodes.filter(code => !model.preferences.favorites.includes(code))]
    .filter(code => draft[code] ?? model.preferences.favorites.includes(code));
  async function toggle(code: Currency) {
    if (running.current.has(code)) return;
    running.current.add(code);
    setDraft(previous => ({ ...previous, [code]: !favorites.includes(code) }));
    setError(null);
    try { await model.toggleFavourite(code); }
    catch (cause) { setError(report(cause, 'storage')); }
    finally {
      running.current.delete(code);
      setDraft(previous => { const next = { ...previous }; delete next[code]; return next; });
    }
  }
  return { favorites, toggle, error, pending: (code: Currency) => draft[code] !== undefined };
}
