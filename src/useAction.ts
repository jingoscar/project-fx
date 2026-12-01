import { useCallback, useEffect, useRef, useState } from 'react';
import { report, type ErrorContext, type Issue } from './errors';

// One visible action owns its progress and error; the ref also blocks taps before React renders.
export function useAction(context: ErrorContext = 'app') {
  const running = useRef(false);
  const mounted = useRef(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Issue | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const clearError = useCallback(() => setError(null), []);
  const run = useCallback(async (work: () => void | Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setError(null);
    try {
      const result = work();
      if (result) { setPending(true); await result; }
    }
    catch (cause) { const issue = report(cause, context); if (mounted.current) setError(issue); }
    finally { running.current = false; if (mounted.current) setPending(false); }
  }, [context]);
  return { run, pending, error, clearError };
}
