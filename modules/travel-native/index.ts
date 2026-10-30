import { requireOptionalNativeModule } from 'expo';
import type { EventSubscription } from 'expo-modules-core';

export type WidgetSnapshot = {
  version: 1; source: string; home: string; quote: string; rateDate: string;
  tripId: string; spend: string | null; updatedAt: string;
  // Added for the Pro widgets; optional so older snapshots still decode. Trip fields are null when spend is hidden.
  pro?: boolean; trip?: string | null; tint?: string; daily?: string | null; categories?: { name: string; amount: string }[];
};
type TravelNative = {
  product(): Promise<{ id: string; price: string; name: string }>;
  entitled(): Promise<boolean>;
  purchase(): Promise<'purchased' | 'pending' | 'cancelled' | 'unavailable'>;
  restore(): Promise<boolean>;
  writeWidget(json: string): Promise<void>;
  addListener(event: 'entitlementChanged', listener: (event: { active: boolean }) => void): EventSubscription;
};
export const travelNative = requireOptionalNativeModule<TravelNative>('TravelNative');
export function requireTravelNative() {
  if (!travelNative) throw new Error('This feature requires the PocketFX iOS development build, not the browser or Expo Go.');
  return travelNative;
}
