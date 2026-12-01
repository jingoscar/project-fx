import { readPrefix, writeAtomic } from './data/storage';
import { parseLink } from './domain';

// Device-level, outside every account namespace: has this device finished the first-run Intro?
// The launch splash plays only when it has, so first-run users go straight into the Intro.
const KEY = 'launch-splash';
export async function splashAllowed() {
  try { return (await readPrefix(KEY)).some(row => row.key === KEY && row.value === 'on'); }
  catch { return false; }
}
export function rememberOnboarded(onboarded: boolean) {
  return writeAtomic([{ key: KEY, value: onboarded ? 'on' : null }]);
}
// Widget, notification and pouchy:// launches go straight to their target, without the splash.
export const isLaunchLink = (url: string | null | undefined) => !!url && parseLink(url) !== null;

export interface LaunchTarget { x: number; y: number; width: number; height: number }
let target: LaunchTarget | null = null;
// Convert reports where its converted amount sits, so the splash tag can land on it.
export function setLaunchTarget(next: LaunchTarget | null) { target = next; }
export const launchTarget = () => target;
