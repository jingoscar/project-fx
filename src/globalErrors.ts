import { LogBox, Platform } from 'react-native';
import { publish, report } from './errors';

let installed = false;
// Routes uncaught exceptions and unhandled promise rejections into the Issue pipeline instead of the red screen.
export function installGlobalErrorHandlers() {
  if (installed) return;
  installed = true;
  LogBox.ignoreAllLogs(true);
  const handle = (error: unknown, fatal: boolean) => {
    const issue = report(error, 'app');
    if (issue) publish(issue, fatal);
  };
  const globals = globalThis as unknown as {
    ErrorUtils?: { setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void };
    HermesInternal?: { enablePromiseRejectionTracker?: (options: object) => void };
  };
  globals.ErrorUtils?.setGlobalHandler((error, isFatal) => handle(error, !!isFatal));
  globals.HermesInternal?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id: number, error: unknown) => handle(error, false),
    onHandled: () => undefined,
  });
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', event => { event.preventDefault(); handle(event.reason, false); });
    window.addEventListener('error', event => { event.preventDefault(); handle(event.error ?? event.message, false); });
  }
}
