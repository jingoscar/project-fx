import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Currency, Rate } from './domain';
import type { CountryCode } from './data/world';

// manual: a rate set on Rates for this pair; null returns Convert to the provider rate.
export type Tabs = { Convert: { source?: Currency; home?: Currency; reset?: number; manual?: string | null } | undefined; Trip: undefined; Passport: undefined; Settings: undefined };
export type Routes = {
  Main: NavigatorScreenParams<Tabs>;
  TripEdit: { id?: string; countries?: CountryCode[] };
  ExpenseEdit: { id?: string; amount?: string; currency?: Currency; rate?: Rate | null };
  Story: { tripId: string; share?: boolean; origin?: { x: number; y: number; width: number; height: number } };
  Pro: { reason?: ProReason } | undefined;
  AutoLog: undefined;
  EverydaySetup: undefined;
  EverydayBackground: undefined;
  Piggy: { id: string };
  PiggyEdit: { id?: string };
  Notifications: undefined;
  Rates: { source: Currency; home: Currency; manual?: string };
};
export type ProReason = 'trips' | 'map' | 'story' | 'pace' | 'multi' | 'export' | 'everyday';
export const navigation = createNavigationContainerRef<Routes>();
// Free covers three trips; past that, starting another opens Pro instead. Existing trips always stay open.
export function openNewTrip(allowed: boolean, entitlementReady = true) {
  if (allowed || !entitlementReady) navigation.navigate('TripEdit', {});
  else navigation.navigate('Pro', { reason: 'trips' });
}
