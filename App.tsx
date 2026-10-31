import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import Animated, { FadeOut, useReducedMotion } from 'react-native-reanimated';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ModelProvider, useModelContext } from './src/model';
import { parseLink } from './src/domain';
import { navigation, type Routes } from './src/navigation';
import { MainTabs } from './src/tabs';
import { TripEditScreen } from './src/screens/Trips';
import { ExpenseScreen } from './src/screens/Expense';
import { ProScreen, StoryScreen } from './src/screens/Premium';
import { AutoLogScreen } from './src/screens/AutoLog';
import { Intro } from './src/screens/Intro';
import { Button, Glass, Icon, Page, T, dropIn, fontFiles, liftOut, useTheme } from './src/ui';
import { UserError, report, type IssueKind } from './src/errors';
import { installGlobalErrorHandlers } from './src/globalErrors';
import { translucentHeader } from './src/header';
import { AppErrorBoundary } from './src/components/ErrorBoundary';
import type { SFSymbol } from 'expo-symbols';

installGlobalErrorHandlers();

const Stack = createNativeStackNavigator<Routes>();
// Native iOS close button for sheets (a Liquid Glass "x" on iOS 26).
const closeItem = (close: () => void) => ({ type: 'button' as const, label: 'Close', accessibilityLabel: 'Close', icon: { type: 'sfSymbol' as const, name: 'xmark' as const }, onPress: close });
const issueSymbol: Record<IssueKind, SFSymbol> = {
  offline: 'wifi.slash', timeout: 'clock.fill', service: 'icloud.slash', rates: 'arrow.left.arrow.right', storage: 'internaldrive',
  auth: 'person.crop.circle.badge.exclamationmark', sync: 'arrow.triangle.2.circlepath', purchase: 'creditcard.fill', input: 'info.circle.fill', unknown: 'exclamationmark.triangle.fill',
};
function Banner({ tone, kind, children }: { tone: 'error' | 'notice'; kind?: IssueKind; children: React.ReactNode }) {
  const { c } = useTheme();
  const calm = kind === 'offline' || kind === 'input' || kind === 'rates' || kind === 'sync' || kind === 'timeout';
  const color = tone === 'notice' ? c.success : calm ? c.accent : c.danger;
  const reduced = useReducedMotion();
  return <Animated.View entering={dropIn(reduced)} exiting={liftOut(reduced)}><Glass style={{ marginHorizontal: 12, marginTop: 6, padding: 14, gap: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
    <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
      <Icon name={tone === 'error' && kind ? issueSymbol[kind] : 'checkmark.circle.fill'} size={18} color={color} />
    </View>
    <View style={{ flex: 1, gap: 2 }}>{children}</View>
  </Glass></Animated.View>;
}
function BannerAction({ title, onPress }: { title: string; onPress: () => void }) {
  const { s } = useTheme();
  return <Pressable accessibilityRole="button" hitSlop={8} onPress={onPress} style={{ minHeight: 32, justifyContent: 'center' }}><T style={s.link}>{title}</T></Pressable>;
}
function AppContent() {
  const model = useModelContext();
  const { c, s, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.solid, text: c.ink, border: c.line } };
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  useEffect(() => {
    Linking.getInitialURL().then(setPendingUrl).catch(e => model.setError(e));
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
      if (navigation.getCurrentRoute()?.name === 'ExpenseEdit') throw new UserError('Finish or cancel the expense draft, then tap the widget again.');
      const trip = model.records.find(r => r.kind === 'trip' && r.id === link.trip && !r.deleted);
      if (trip) await model.updatePreferences({ activeTrip: trip.id });
      if (link.screen === 'trip' && trip) navigation.navigate('Main', { screen: 'Trip' });
      else navigation.navigate('Main', { screen: 'Convert', params: { source: link.source ?? undefined, reset: Date.now() } });
      if (link.trip && !trip) model.setError(new UserError('That trip is unavailable on this device. The converter is still ready to use.'));
    });
  }
  useEffect(() => { void handleLink(); }, [pendingUrl, model.ready, model.preferences.onboarded]);
  useEffect(() => {
    if (!model.error || model.error.kind === 'storage') return;
    const timer = setTimeout(model.clearError, 12000);
    return () => clearTimeout(timer);
  }, [model.error]);
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    {!model.ready ? <Page><ActivityIndicator color={c.accent} /><T style={{ textAlign: 'center' }}>Opening your records...</T>{model.error && <Button title="Retry" onPress={() => void model.attempt(async () => { await model.reload(); })} />}</Page>
      : !model.preferences.onboarded ? <Animated.View key="welcome" exiting={FadeOut.duration(240)} style={{ flex: 1 }}><Intro /></Animated.View>
        : <NavigationContainer ref={navigation} theme={navTheme} onReady={() => void handleLink()}>
          <Stack.Navigator screenOptions={{ ...translucentHeader(c), headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen name="TripEdit" component={TripEditScreen} options={({ navigation: nav }) => ({ title: 'Trip', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="ExpenseEdit" component={ExpenseScreen} options={({ navigation: nav }) => ({ title: 'Expense', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="Story" component={StoryScreen} options={{ title: 'Trip story' }} />
            <Stack.Screen name="Pro" component={ProScreen} options={({ navigation: nav }) => ({ title: 'Pro', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="AutoLog" component={AutoLogScreen} options={{ title: 'Auto-log' }} />
          </Stack.Navigator>
        </NavigationContainer>}
    <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, pointerEvents: 'box-none' }}>
      {!!model.error && <Banner tone="error" kind={model.error.kind}>
        <T accessibilityRole="alert" style={{ fontWeight: '700' }}>{model.error.title}</T>
        <T style={s.muted}>{model.error.message}</T>
        {model.error.kind !== 'input' && <T style={[s.muted, { fontSize: 11 }]}>Ref {model.error.code}</T>}
        <View style={[s.row, { justifyContent: 'flex-start', gap: 18 }]}>
          {model.error.retry && <BannerAction title="Try again" onPress={() => { const retry = model.error!.retry!; model.clearError(); retry(); }} />}
          <BannerAction title="Dismiss" onPress={model.clearError} />
        </View>
      </Banner>}
      {model.notice && <Banner tone="notice">
        <T accessibilityLiveRegion="polite" style={[s.muted, { color: c.ink }]}>{model.notice.text}</T>
        <View style={[s.row, { justifyContent: 'flex-start', gap: 18 }]}>
          {model.notice.undo && <BannerAction title="Undo" onPress={() => void model.attempt(async () => {
            await model.save(model.notice!.undo!); model.setNotice(null); await model.syncNow();
          })} />}
          <BannerAction title="Dismiss" onPress={() => model.setNotice(null)} />
        </View>
      </Banner>}
    </View>
  </View>;
}
export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><StatusBar style="auto" /><AppErrorBoundary><Shell /></AppErrorBoundary></SafeAreaProvider></GestureHandlerRootView>;
}
function Shell() {
  const { c, dark } = useTheme();
  // Poppins is bundled with the app; if registering it ever fails, carry on in the system face rather than block launch.
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  useEffect(() => { if (fontError) report(fontError, 'app'); }, [fontError]);
  return <View style={{ flex: 1, backgroundColor: dark ? '#000' : '#DCDCE0' }}>
    <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: c.bg }}>
      {(fontsLoaded || fontError) && <ModelProvider><AppContent /></ModelProvider>}
    </View>
  </View>;
}
