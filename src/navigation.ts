import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Currency, Rate } from './domain';
import type { CountryCode } from './data/world';

export type Tabs = { Convert: { source?: Currency; reset?: number } | undefined; Trip: undefined; Passport: undefined; Settings: undefined };
export type Routes = {
  Main: NavigatorScreenParams<Tabs>;
  TripEdit: { id?: string; countries?: CountryCode[] };
  ExpenseEdit: { id?: string; amount?: string; currency?: Currency; rate?: Rate | null };
  Story: { tripId: string };
  Pro: undefined;
};
export const navigation = createNavigationContainerRef<Routes>();
