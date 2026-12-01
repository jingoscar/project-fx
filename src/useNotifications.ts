import { useEffect, useSyncExternalStore } from 'react';
import { HISTORY_AGE, loadNotifications, notificationSnapshot, subscribeNotifications } from './notifications';

export function useNotifications() {
  const state = useSyncExternalStore(subscribeNotifications, notificationSnapshot, notificationSnapshot);
  useEffect(() => { void loadNotifications(); }, []);
  useEffect(() => {
    if (!state.entries.length) return;
    const expires = Math.min(...state.entries.map(entry => entry.updatedAt + HISTORY_AGE));
    const timer = setTimeout(() => void loadNotifications(), Math.max(1, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [state.entries]);
  return state;
}
