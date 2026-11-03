import React from 'react';
import { Pressable, View } from 'react-native';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import type { Tabs } from './navigation';
import { ConvertScreen } from './screens/Convert';
import { PassportScreen, TripScreen } from './screens/Trips';
import { SettingsScreen } from './screens/Settings';
import { RatePill, useActivePair } from './components/RatePill';
import { Glass, T, TabIcon, useTheme } from './ui';

const Tab = createBottomTabNavigator<Tabs>();

function PillBar({ state, navigation, insets, accessory }: BottomTabBarProps & { accessory: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 12, gap: 8, backgroundColor: c.backdrop[c.backdrop.length - 1] }}>
    {state.routes[state.index].name !== 'Convert' && <Glass style={{ height: 52, borderRadius: 26 }}>{accessory}</Glass>}
    <Glass style={{ flexDirection: 'row', borderRadius: 32, padding: 4 }}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const color = focused ? c.ink : c.muted;
        return <Pressable key={route.key} testID={`tab-${route.name}`} accessibilityRole="tab" accessibilityLabel={route.name} accessibilityState={{ selected: focused }}
          onPress={() => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          }}
          style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6, borderRadius: 28, backgroundColor: focused ? c.fill : 'transparent' }}>
          <TabIcon name={route.name} color={color} />
          <T style={{ fontSize: 10, lineHeight: 12, fontWeight: '600', color }}>{route.name}</T>
        </Pressable>;
      })}
    </Glass>
  </View>;
}
export function MainTabs() {
  const { c } = useTheme();
  const { source, home, rate, message } = useActivePair();
  return <Tab.Navigator tabBar={props => <PillBar {...props} accessory={<RatePill source={source} home={home} rate={rate} message={message} />} />}
    screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
    <Tab.Screen name="Convert" component={ConvertScreen} />
    <Tab.Screen name="Trip" component={TripScreen} />
    <Tab.Screen name="Passport" component={PassportScreen} />
    <Tab.Screen name="Settings" component={SettingsScreen} />
  </Tab.Navigator>;
}
