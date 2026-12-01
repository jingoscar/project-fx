import { requireOptionalNativeModule } from 'expo';
import type { EventSubscription } from 'expo-modules-core';

export type WidgetSnapshot = {
  version: 1; source: string; home: string; quote: string; rateDate: string;
  tripId: string; spend: string | null; updatedAt: string;
  // Added for the Pro widgets; optional so older snapshots still decode. Trip fields are null when spend is hidden.
  pro?: boolean; trip?: string | null; tint?: string; daily?: string | null; categories?: { name: string; amount: string }[];
};
type TravelNative = {
  diagnosticsAllowed?: boolean;
  storyVersion?: number;
  globeVersion?: number;
  exportStory?(json: string, format: 'mp4' | 'png', reducedMotion: boolean): Promise<string>;
  cancelStoryExport?(): Promise<void>;
  /** Replaces every scheduled piggybank reminder. Absent on binaries built before piggybanks. */
  scheduleReminders?(json: string): Promise<void>;
  product(): Promise<{ id: string; price: string; name: string }>;
  entitled(): Promise<boolean>;
  purchase(): Promise<'purchased' | 'pending' | 'cancelled' | 'unavailable'>;
  restore(): Promise<boolean>;
  writeWidget(json: string): Promise<void>;
  readInbox(): Promise<{ id: string; json: string }[]>;
  clearInbox(ids: string[]): Promise<void>;
  setAutoLog(on: boolean): Promise<void>;
  requestNotifications(): Promise<boolean>;
  // Hex APNs device token for rate alerts. Registering doesn't prompt; permission is asked separately.
  pushToken(): Promise<string>;
  // The pouchy:// link from the last tapped Pouchy notification, cleared once read.
  takeNotificationLink(): string | null;
  readNotificationHistory?(): Promise<{ id: string; date: string; url: string }[]>;
  addListener(event: 'entitlementChanged', listener: (event: { active: boolean }) => void): EventSubscription;
  addListener(event: 'notificationOpened', listener: () => void): EventSubscription;
  addListener(event: 'notificationReceived', listener: () => void): EventSubscription;
};
export const travelNative = requireOptionalNativeModule<TravelNative>('TravelNative');
export function requireTravelNative() {
  if (!travelNative) throw new Error('This feature requires the Pouchy iOS development build, not the browser or Expo Go.');
  return travelNative;
}
