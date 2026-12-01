import React from 'react';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import type { SFSymbol } from 'expo-symbols';
import type { Tabs } from './navigation';
import { ConvertScreen } from './screens/Convert';
import { PassportScreen, TripScreen } from './screens/Trips';
import { SettingsScreen } from './screens/Settings';
import { RatePill, useActivePair } from './components/RatePill';
import { useTheme } from './ui';
import { translucentHeader } from './header';
import { signedInOnly } from './components/SignInGate';

const Tab = createNativeBottomTabNavigator<Tabs>();
// Records need an account; guests can open these tabs and sign in from them.
const Trip = signedInOnly(TripScreen, 'Trip.');
const Passport = signedInOnly(PassportScreen, 'Passport.');
const symbols: Record<keyof Tabs, [SFSymbol, SFSymbol]> = {
  Convert: ['arrow.left.arrow.right.circle', 'arrow.left.arrow.right.circle.fill'],
  Trip: ['suitcase', 'suitcase.fill'],
  Passport: ['globe.americas', 'globe.americas.fill'],
  Settings: ['gearshape', 'gearshape.fill'],
};

export function MainTabs() {
  const { c } = useTheme();
  const { source, home, rate, message, loading } = useActivePair();
  return <Tab.Navigator screenOptions={({ route }) => ({
    ...translucentHeader(c),
    headerTitle: `${route.name}.`,
    tabBarActiveTintColor: c.ink,
    tabBarMinimizeBehavior: 'onScrollDown',
    tabBarIcon: ({ focused }) => ({ type: 'sfSymbol', name: symbols[route.name][focused ? 1 : 0] }),
    // The converter already shows its rate, so the floating rate bar stays out of the keypad's way there.
    bottomAccessory: route.name === 'Convert' ? undefined
      : ({ placement }) => <RatePill source={source} home={home} rate={rate} message={message} loading={loading} compact={placement === 'inline'} />,
  })}>
    <Tab.Screen name="Convert" component={ConvertScreen} />
    <Tab.Screen name="Trip" component={Trip} />
    <Tab.Screen name="Passport" component={Passport} />
    <Tab.Screen name="Settings" component={SettingsScreen} />
  </Tab.Navigator>;
}
