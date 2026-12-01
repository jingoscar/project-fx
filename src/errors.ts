// Central error policy: every failure becomes a calm, human Issue. Raw messages and stacks never reach the UI.
export type IssueKind = 'offline' | 'timeout' | 'service' | 'rates' | 'storage' | 'auth' | 'sync' | 'purchase' | 'input' | 'unknown';
export type ErrorContext = 'rates' | 'sync' | 'storage' | 'purchase' | 'auth' | 'app';
export interface Issue { code: string; kind: IssueKind; title: string; message: string; retryable: boolean }

// Only UserError messages are written for people and may be shown verbatim.
export class UserError extends Error {
  constructor(message: string) { super(message); this.name = 'UserError'; }
}
export class ServiceError extends Error {
  constructor(readonly status: number, message = `Service responded ${status}`) { super(message); this.name = 'ServiceError'; }
}

const prefix: Record<IssueKind, string> = { offline: 'NET', timeout: 'TMO', service: 'SVC', rates: 'RTE', storage: 'STO', auth: 'AUT', sync: 'SYN', purchase: 'PUR', input: 'INP', unknown: 'ERR' };
const offlinePattern = /network request failed|failed to fetch|load failed|internet connection appears|network connection was lost|offline|enotfound|econnrefused|econnreset/i;
const storagePattern = /sqlite|database is locked|disk i\/o|disk is full|quota|indexeddb|nscocoaerrordomain|no space left/i;

function fingerprint(error: unknown) {
  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : String(error);
  let hash = 5381;
  for (const char of `${name}:${message}`.slice(0, 160)) hash = ((hash << 5) + hash + char.charCodeAt(0)) >>> 0;
  return hash.toString(36).toUpperCase().padStart(4, '0').slice(-4);
}
function make(error: unknown, kind: IssueKind, title: string, message: string, retryable = true): Issue {
  return { code: `PFX-${prefix[kind]}-${fingerprint(error)}`, kind, title, message, retryable };
}
const asRecord = (error: unknown) => (typeof error === 'object' && error !== null ? error as Record<string, unknown> : {});

// Returns null for deliberate user cancellations, which deserve silence rather than an alert.
export function toIssue(error: unknown, context: ErrorContext = 'app'): Issue | null {
  const record = asRecord(error);
  const name = error instanceof Error ? error.name : String(record.name ?? '');
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : typeof record.message === 'string' ? record.message : '';
  const code = String(record.code ?? '');
  if (code === 'ERR_REQUEST_CANCELED' || code === 'ERR_CANCELED') return null;
  if (name === 'UserError') return make(error, 'input', 'Check this', text, false);
  if (name === 'SessionEnded') return make(error, 'auth', 'Sign in again to sync', 'Your records are safe on this iPhone. Sign in with Apple in Settings to upload them.', false);
  if (name === 'AbortError' || /timed? ?out|aborted/i.test(text)) {
    if (context === 'rates') return make(error, 'timeout', 'Rates are slow', 'The rate service took too long to answer.');
    return make(error, 'timeout', 'That took too long', 'Please check your connection and try again.');
  }
  if (name === 'AuthRetryableFetchError' || name === 'FunctionsFetchError' || offlinePattern.test(text)) {
    if (context === 'rates') return make(error, 'offline', 'You\u2019re offline', 'Rates refresh as soon as you\u2019re back online.');
    if (context === 'sync') return make(error, 'offline', 'You\u2019re offline', 'Your changes stay on this device and sync later.');
    return make(error, 'offline', 'You\u2019re offline', 'Check your connection and try again.');
  }
  if (name === 'ServiceError') {
    const status = Number(record.status);
    if (context === 'rates' && (status === 404 || status === 422)) return make(error, 'rates', 'No rate for this pair', 'Enter a rate by hand to keep going.', false);
    if (context === 'rates') return make(error, 'service', 'Rates are unavailable', 'The rate service is having a moment. Try again shortly.');
    return make(error, 'service', 'Service unavailable', 'Our servers are having a moment. Please try again shortly.');
  }
  if (context === 'rates') return make(error, 'service', 'Rates are unavailable', 'The rate service sent something unexpected. Try again shortly.');
  if (name.startsWith('Auth') || record.__isAuthError === true) return make(error, 'auth', 'Sign-in problem', 'Please sign in again to continue.');
  if (context === 'storage' || storagePattern.test(text)) return make(error, 'storage', 'Can\u2019t reach your records', 'Free up some storage, then try again.');
  if (context === 'purchase') return make(error, 'purchase', 'Purchase didn\u2019t finish', 'Your free features are unchanged. Try again or use Restore purchases.');
  if (context === 'sync') return make(error, 'sync', 'Sync paused', 'Your changes are saved on this device. We\u2019ll try again soon.');
  return make(error, 'unknown', 'Something went wrong', 'Please try again. If it keeps happening, contact support with the reference below.');
}

// Inline form validation: show hand-written messages, never library internals.
export const inputMessage = (error: unknown, fallback: string) => (error instanceof UserError || asRecord(error).name === 'UserError' ? (error as Error).message : fallback);

type Listener = (issue: Issue, fatal: boolean) => void;
const listeners = new Set<Listener>();
const reporters = new Set<(issue: Issue, context: ErrorContext) => void>();
export function subscribeReports(listener: (issue: Issue, context: ErrorContext) => void) {
  reporters.add(listener);
  return () => { reporters.delete(listener); };
}
const recent: { code: string; kind: IssueKind; at: number }[] = [];
const lastPublished = new Map<string, number>();
export function subscribeIssues(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
// Logs for developers (Metro / Xcode console only) and returns the person-facing Issue.
export function report(error: unknown, context: ErrorContext = 'app'): Issue | null {
  const issue = toIssue(error, context);
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn(`[Pouchy] ${issue?.code ?? 'cancelled'}`, error);
  if (issue) {
    recent.push({ code: issue.code, kind: issue.kind, at: Date.now() }); if (recent.length > 20) recent.shift();
    reporters.forEach(listener => listener(issue, context));
  }
  return issue;
}
// Used by process-wide hooks; identical issues inside three seconds are collapsed.
export function publish(issue: Issue, fatal: boolean, now = Date.now()) {
  if (!fatal && now - (lastPublished.get(issue.code) ?? 0) < 3000) return;
  lastPublished.set(issue.code, now);
  listeners.forEach(listener => listener(issue, fatal));
}
export const recentIssues = () => recent.slice();
