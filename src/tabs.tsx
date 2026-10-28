import React from 'react';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import type { SFSymbol } from 'expo-symbols';
import type { Tabs } from './navigation';
import { ConvertScreen } from './screens/Convert';
import { JournalScreen, TripScreen } from './screens/Trips';
import { SettingsScreen } from './screens/Settings';
import { RatePill, useActivePair } from './components/RatePill';
import { useTheme } from './ui';

const Tab = createNativeBottomTabNavigator<Tabs>();
const symbols: Record<keyof Tabs, [SFSymbol, SFSymbol]> = {
  Convert: ['arrow.left.arrow.right.circle', 'arrow.left.arrow.right.circle.fill'],
  Trip: ['suitcase', 'suitcase.fill'],
  Journal: ['book', 'book.fill'],
  Settings: ['gearshape', 'gearshape.fill'],
};

export function MainTabs() {
  const { c } = useTheme();
  const { source, home, rate, message } = useActivePair();
  return <Tab.Navigator screenOptions={({ route }) => ({
    tabBarActiveTintColor: c.ink,
    tabBarMinimizeBehavior: 'onScrollDown',
    tabBarIcon: ({ focused }) => ({ type: 'sfSymbol', name: symbols[route.name][focused ? 1 : 0] }),
    bottomAccessory: ({ placement }) => <RatePill source={source} home={home} rate={rate} message={message} compact={placement === 'inline'} />,
  })}>
    <Tab.Screen name="Convert" component={ConvertScreen} />
    <Tab.Screen name="Trip" component={TripScreen} />
    <Tab.Screen name="Journal" component={JournalScreen} />
    <Tab.Screen name="Settings" component={SettingsScreen} />
  </Tab.Navigator>;
}
