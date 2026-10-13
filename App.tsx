import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ModelProvider, useModelContext } from './src/model';
import { currencySchema, parseLink } from './src/domain';
import { navigation, type Routes, type Tabs } from './src/navigation';
import { ConvertScreen } from './src/screens/Convert';
import { TripEditScreen, TripScreen, JournalScreen } from './src/screens/Trips';
import { ExpenseScreen } from './src/screens/Expense';
import { ProScreen, StoryScreen } from './src/screens/Premium';
import { SettingsScreen } from './src/screens/Settings';
import { CurrencyPicker } from './src/components/CurrencyPicker';
import { Button, Card, Orbit, Page, T, TabIcon, Title, colors, s } from './src/ui';

const Tab = createBottomTabNavigator<Tabs>();
const Stack = createNativeStackNavigator<Routes>();
function MainTabs() {
  return <Tab.Navigator screenOptions={({ route }) => ({
    headerShown: false, tabBarActiveTintColor: colors.blue, tabBarInactiveTintColor: colors.muted,
    tabBarButtonTestID: `tab-${route.name}`,
    tabBarLabelStyle: { fontFamily: 'Poppins', fontSize: 10 }, tabBarStyle: { backgroundColor: '#fff' },
    sceneStyle: { backgroundColor: '#fff' },
    tabBarIcon: ({ color }) => <TabIcon name={route.name} color={color} />,
  })}>
    <Tab.Screen name="Convert" component={ConvertScreen} /><Tab.Screen name="Trip" component={TripScreen} />
    <Tab.Screen name="Journal" component={JournalScreen} /><Tab.Screen name="Settings" component={SettingsScreen} />
  </Tab.Navigator>;
}
function Welcome() {
  const model = useModelContext();
  const [home, setHome] = useState(model.preferences.home);
  return <Page><T style={s.subtitle}>PocketFX</T><Card style={s.dark}><Orbit /></Card><Title>New places.{'\n'}Familiar prices.</Title>
    <T style={s.muted}>A fast currency check, less guesswork, and one place for every trip expense.</T>
    <CurrencyPicker label="Your home currency" value={home} onChange={setHome} />
    <Button title="Get started" loading={model.busy} onPress={() => void model.attempt(() => model.updatePreferences({ home: currencySchema.parse(home), onboarded: true }))} />
    <T style={s.muted}>No account needed. No permissions to grant. Records stay on this device until you choose to sync them.</T>
  </Page>;
}
function AppContent() {
  const model = useModelContext();
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  useEffect(() => {
    Linking.getInitialURL().then(setPendingUrl).catch(e => model.setError(String(e)));
    const listener = Linking.addEventListener('url', event => setPendingUrl(event.url));
    return () => listener.remove();
  }, []);
  async function handleLink() {
    if (!pendingUrl || !navigation.isReady() || !model.ready || !model.preferences.onboarded) return;
    const url = pendingUrl; setPendingUrl(null);
    await model.attempt(async () => {
      const link = parseLink(url);
      if (!link) return;
      // Never let an incoming widget link discard an open expense form.
      if (navigation.getCurrentRoute()?.name === 'ExpenseEdit') throw new Error('Finish or cancel the expense draft, then tap the widget again.');
      const trip = model.records.find(r => r.kind === 'trip' && r.id === link.trip && !r.deleted);
      if (trip) await model.updatePreferences({ activeTrip: trip.id });
      navigation.navigate('Main', { screen: 'Convert', params: { source: link.source ?? undefined, reset: Date.now() } });
      if (link.trip && !trip) model.setError('That trip is unavailable on this device. The converter is still ready to use.');
    });
  }
  useEffect(() => { void handleLink(); }, [pendingUrl, model.ready, model.preferences.onboarded]);
  return <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }} edges={['top']}>
    {!!model.error && <View style={{ padding: 12, backgroundColor: '#f5f5f7', borderBottomWidth: 1, borderColor: colors.line }}>
      <T accessibilityRole="alert" style={s.small}>{model.error}</T>
      <Pressable accessibilityRole="button" onPress={() => model.setError('')}><T style={s.link}>Dismiss</T></Pressable>
    </View>}
    {model.notice && <View style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#f5f5f7' }}>
      <T accessibilityLiveRegion="polite" style={s.small}>{model.notice.text}</T>
      <View style={s.row}>
        {model.notice.undo && <Pressable accessibilityRole="button" onPress={() => void model.attempt(async () => {
          await model.save(model.notice!.undo!); model.setNotice(null); await model.syncNow();
        })}><T style={s.link}>Undo</T></Pressable>}
        <Pressable accessibilityRole="button" onPress={() => model.setNotice(null)}><T style={s.link}>Dismiss</T></Pressable>
      </View>
    </View>}
    {!model.ready ? <Page><ActivityIndicator /><T>Opening your records...</T>{model.error && <Button title="Retry local storage" onPress={() => void model.attempt(async () => { await model.reload(); })} />}</Page>
      : !model.preferences.onboarded ? <Welcome />
        : <NavigationContainer ref={navigation} onReady={() => void handleLink()}>
          <Stack.Navigator screenOptions={{ headerTitleStyle: { fontFamily: 'Poppins600' }, headerTintColor: colors.ink, contentStyle: { backgroundColor: '#fff' } }}>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen name="TripEdit" component={TripEditScreen} options={{ title: 'Trip', presentation: 'modal' }} />
            <Stack.Screen name="ExpenseEdit" component={ExpenseScreen} options={{ title: 'Expense', presentation: 'modal' }} />
            <Stack.Screen name="Story" component={StoryScreen} options={{ title: 'Trip story' }} />
            <Stack.Screen name="Pro" component={ProScreen} options={{ title: 'PocketFX Pro', presentation: 'modal' }} />
          </Stack.Navigator>
        </NavigationContainer>}
  </SafeAreaView>;
}
export default function App() {
  const [fonts, error] = useFonts({
    Poppins: require('./assets/fonts/Poppins-Regular.ttf'), Poppins500: require('./assets/fonts/Poppins-Medium.ttf'),
    Poppins600: require('./assets/fonts/Poppins-SemiBold.ttf'), Poppins700: require('./assets/fonts/Poppins-Bold.ttf'),
  });
  if (error) return <View style={{ padding: 30 }}><T>Unable to load bundled fonts: {error.message}</T></View>;
  if (!fonts) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator /></View>;
  return <SafeAreaProvider><StatusBar style="dark" /><View style={{ flex: 1, backgroundColor: '#e5e5ea' }}>
    <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: '#fff' }}>
      <ModelProvider><AppContent /></ModelProvider>
    </View>
  </View></SafeAreaProvider>;
}
