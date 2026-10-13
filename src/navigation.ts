import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Currency, Rate } from './domain';

export type Tabs = { Convert: { source?: Currency; reset?: number } | undefined; Trip: undefined; Journal: undefined; Settings: undefined };
export type Routes = {
  Main: NavigatorScreenParams<Tabs>;
  TripEdit: { id?: string };
  ExpenseEdit: { id?: string; amount?: string; currency?: Currency; rate?: Rate | null };
  Story: { tripId: string };
  Pro: undefined;
};
export const navigation = createNavigationContainerRef<Routes>();
