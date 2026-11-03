import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Currency, Rate } from './domain';
import type { CountryCode } from './data/world';

export type Tabs = { Convert: { source?: Currency; reset?: number } | undefined; Trip: undefined; Passport: undefined; Settings: undefined };
export type Routes = {
  Main: NavigatorScreenParams<Tabs>;
  TripEdit: { id?: string; countries?: CountryCode[] };
  ExpenseEdit: { id?: string; amount?: string; currency?: Currency; rate?: Rate | null };
  Story: { tripId: string };
  Pro: { reason?: ProReason } | undefined;
  AutoLog: undefined;
};
export type ProReason = 'trips' | 'map' | 'story' | 'pace' | 'multi' | 'export';
export const navigation = createNavigationContainerRef<Routes>();
// Free covers three trips; past that, starting another opens Pro instead. Existing trips always stay open.
export function openNewTrip(allowed: boolean) {
  if (allowed) navigation.navigate('TripEdit', {});
  else navigation.navigate('Pro', { reason: 'trips' });
}
