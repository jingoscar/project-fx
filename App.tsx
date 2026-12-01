import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { DarkTheme, DefaultTheme, NavigationContainer, StackActions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ModelProvider, useModelContext } from './src/model';
import { useAction } from './src/useAction';
import { parseLink } from './src/domain';
import { navigation, type Routes } from './src/navigation';
import { travelNative } from './modules/travel-native';
import { MainTabs } from './src/tabs';
import { TripEditScreen } from './src/screens/Trips';
import { ExpenseScreen } from './src/screens/Expense';
import { ProScreen } from './src/screens/Premium';
import { StoryScreen } from './src/screens/Story';
import { storyAvailable } from './src/components/StoryCanvas';
import { AutoLogScreen } from './src/screens/AutoLog';
import { EverydayBackgroundScreen, EverydaySetupScreen } from './src/screens/Everyday';
import { PiggyEditScreen, PiggyScreen } from './src/screens/Piggy';
import { RatesScreen } from './src/screens/Rates';
import { NotificationsScreen } from './src/screens/Notifications';
import { Intro } from './src/screens/Intro';
import { LaunchSplash } from './src/components/LaunchSplash';
import { isLaunchLink, rememberOnboarded, splashAllowed } from './src/launch';
import { ActionError, Button, Glass, Icon, Page, T, fontFiles, useTheme } from './src/ui';
import { alpha } from './src/tint';
import { UserError, report, type IssueKind } from './src/errors';
import { installGlobalErrorHandlers } from './src/globalErrors';
import { installNotificationHistory } from './src/notifications';
import { refreshAlerts } from './src/services/alerts';
import { translucentHeader } from './src/header';
import { AppErrorBoundary } from './src/components/ErrorBoundary';
import { signedInOnly } from './src/components/SignInGate';
import type { SFSymbol } from 'expo-symbols';

installNotificationHistory();
installGlobalErrorHandlers();

const Stack = createNativeStackNavigator<Routes>();
// Screens that create or change records ask guests to sign in instead.
const TripEdit = signedInOnly(TripEditScreen, 'New trip.');
const ExpenseEdit = signedInOnly(ExpenseScreen, 'Expense.');
const AutoLog = signedInOnly(AutoLogScreen, 'Auto-log.');
const Piggy = signedInOnly(PiggyScreen, 'Piggybank.');
const PiggyEdit = signedInOnly(PiggyEditScreen, 'Piggybank.');
// Native iOS close button for sheets (a Liquid Glass "x" on iOS 26).
const closeItem = (close: () => void) => ({ type: 'button' as const, label: 'Close', accessibilityLabel: 'Close', icon: { type: 'sfSymbol' as const, name: 'xmark' as const }, onPress: close });
const issueSymbol: Record<IssueKind, SFSymbol> = {
  offline: 'wifi.slash', timeout: 'clock.fill', service: 'icloud.slash', rates: 'arrow.left.arrow.right', storage: 'internaldrive',
  auth: 'person.crop.circle.badge.exclamationmark', sync: 'arrow.triangle.2.circlepath', purchase: 'creditcard.fill', input: 'info.circle.fill', unknown: 'exclamationmark.triangle.fill',
};
const settle = { dampingRatio: 0.8, duration: 450 };
const rise = () => {
  'worklet';
  return { initialValues: { opacity: 0, transform: [{ translateY: 40 }, { scale: 0.9 }] },
    animations: { opacity: withTiming(1, { duration: 180 }), transform: [{ translateY: withSpring(0, settle) }, { scale: withSpring(1, settle) }] } };
};
const sink = () => {
  'worklet';
  return { initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
    animations: { opacity: withTiming(0, { duration: 160 }), transform: [{ translateY: withTiming(24, { duration: 200 }) }, { scale: withTiming(0.94, { duration: 200 }) }] } };
};
// Apple's momentum projection (Designing Fluid Interfaces): where a flick would come to rest.
const project = (velocity: number) => { 'worklet'; return (velocity / 1000) * 0.998 / (1 - 0.998); };
const rubberband = (over: number) => { 'worklet'; return (over * 100 * 0.55) / (100 + 0.55 * over); };
function Toast({ tone, kind, action, onDismiss, children }: {
  tone: 'error' | 'notice'; kind?: IssueKind; action?: { title: string; onPress: () => void; pending?: boolean }; onDismiss: () => void; children: React.ReactNode;
}) {
  const { c, s } = useTheme();
  const calm = kind === 'offline' || kind === 'input' || kind === 'rates' || kind === 'sync' || kind === 'timeout';
  const color = tone === 'notice' ? c.success : calm ? c.accent : c.danger;
  const reduced = useReducedMotion();
  const x = useSharedValue(0), y = useSharedValue(0), startX = useSharedValue(0), startY = useSharedValue(0);
  const pan = Gesture.Pan().minDistance(8)
    .onStart(() => { startX.value = x.value; startY.value = y.value; })
    .onUpdate(e => {
      x.value = startX.value + e.translationX;
      const next = startY.value + e.translationY;
      y.value = next < 0 ? -rubberband(-next) : next;
    })
    .onEnd(e => {
      const toX = x.value + project(e.velocityX), toY = y.value + project(e.velocityY);
      const gone = (finished?: boolean) => { 'worklet'; if (finished) scheduleOnRN(onDismiss); };
      if (Math.abs(toX) > 140) x.value = withSpring(Math.sign(toX) * 500, { velocity: e.velocityX, dampingRatio: 1, duration: 300 }, gone);
      else if (toY > 60) y.value = withSpring(320, { velocity: e.velocityY, dampingRatio: 1, duration: 300 }, gone);
      else { x.value = withSpring(0, { ...settle, velocity: e.velocityX }); y.value = withSpring(0, { ...settle, velocity: e.velocityY }); }
    });
  const drag = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, Math.max(Math.abs(x.value) / 320, Math.max(y.value, 0) / 220)),
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
  return <Animated.View entering={reduced ? FadeIn.duration(200) : rise} exiting={reduced ? FadeOut.duration(150) : sink} style={{ marginHorizontal: 16 }}>
    <GestureDetector gesture={pan}>
      <Animated.View accessibilityActions={[{ name: 'escape', label: 'Dismiss' }]} onAccessibilityEscape={onDismiss} onAccessibilityAction={onDismiss}
        style={[{ borderRadius: 30, borderCurve: 'continuous', boxShadow: '0 14px 36px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.08)' }, drag]}>
        <Glass style={{ borderRadius: 30, paddingVertical: 12, paddingLeft: 12, paddingRight: action ? 10 : 18, gap: 12, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(color, 0.16) }}>
            <Icon name={tone === 'error' && kind ? issueSymbol[kind] : 'checkmark.circle.fill'} size={20} color={color} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>{children}</View>
          {action && <Pressable accessibilityRole="button" accessibilityLabel={action.title} aria-busy={action.pending} aria-disabled={action.pending} disabled={action.pending} hitSlop={8} onPress={action.onPress}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
            {action.pending ? <ActivityIndicator color={c.accent} /> : <T style={[s.chipText, { color: c.accent }]}>{action.title}</T>}
          </Pressable>}
        </Glass>
      </Animated.View>
    </GestureDetector>
  </Animated.View>;
}
function AppContent() {
  const model = useModelContext();
  const { c, s, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.solid, text: c.ink, border: c.line } };
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const undo = useAction('storage');
  const [launch, setLaunch] = useState<'play' | 'skip' | null>(null);
  // Only the first open waits on the records. Signing in or out later keeps the navigator (and the screen behind
  // a sign-in card) mounted while the other account opens.
  const opened = useRef(false);
  if (model.ready) opened.current = true;
  useEffect(() => {
    const listener = Linking.addEventListener('url', event => setPendingUrl(event.url));
    // A tap can land before JS loads (cold launch), so native holds it until taken.
    const takeTap = () => { const url = travelNative?.takeNotificationLink(); if (url) setPendingUrl(url); return !!url; };
    let linked = takeTap();
    // Only a real URL may replace the pending link: an empty initial URL must not erase a notification tap taken above.
    const initial = Linking.getInitialURL().then(url => { if (url) { setPendingUrl(url); linked ||= isLaunchLink(url); } }).catch(e => model.setError(e));
    void Promise.all([initial, splashAllowed()]).then(([, allowed]) => setLaunch(allowed && !linked ? 'play' : 'skip'));
    const tapped = travelNative?.addListener('notificationOpened', takeTap);
    return () => { listener.remove(); tapped?.remove(); };
  }, []);
  // The splash plays only on devices that have finished the Intro.
  useEffect(() => {
    if (model.ready) void rememberOnboarded(model.preferences.onboarded).catch(e => report(e, 'storage'));
  }, [model.ready, model.preferences.onboarded]);
  useEffect(() => {
    const refresh = () => void refreshAlerts().catch(e => report(e, 'app'));
    refresh();
    const listener = AppState.addEventListener('change', status => { if (status === 'active') refresh(); });
    return () => listener.remove();
  }, []);
  async function handleLink() {
    if (!pendingUrl || !navigation.isReady() || !model.ready || !model.preferences.onboarded) return;
    const url = pendingUrl; setPendingUrl(null);
    await model.attempt(async () => {
      const link = parseLink(url);
      if (!link) return;
      if (link.screen === 'logged') {
        await model.showLogged(link.expense);
        // Start clean: drop every pushed or presented screen so the ledger is the only thing on the stack.
        if ((navigation.getRootState()?.index ?? 0) > 0) navigation.dispatch(StackActions.popToTop());
        navigation.navigate('Main', { screen: 'Trip' });
        return;
      }
      // Never let an incoming widget link discard an open expense form.
      if (navigation.getCurrentRoute()?.name === 'ExpenseEdit') throw new UserError('Finish or cancel the expense draft, then tap the link again.');
      if (link.screen === 'everyday') {
        await model.updatePreferences({ ledger: 'everyday' });
        navigation.navigate('Main', { screen: 'Trip' });
        return;
      }
      const trip = model.records.find(r => r.kind === 'trip' && r.id === link.trip && !r.deleted);
      if (trip) await model.updatePreferences({ activeTrip: trip.id });
      if (link.screen === 'trip' && trip) navigation.navigate('Main', { screen: 'Trip' });
      // Rate alerts link a full pair: open its Rates page on top of whatever was showing.
      else if (link.source && link.home) {
        if ((navigation.getRootState()?.index ?? 0) > 0) navigation.dispatch(StackActions.popToTop());
        navigation.dispatch(StackActions.push('Rates', { source: link.source, home: link.home }));
      } else navigation.navigate('Main', { screen: 'Convert', params: { source: link.source ?? undefined, reset: Date.now() } });
      if (link.trip && !trip) model.setError(new UserError('That trip is unavailable on this device. The converter is still ready to use.'));
    });
  }
  useEffect(() => { void handleLink(); }, [pendingUrl, model.ready, model.preferences.onboarded]);
  useEffect(() => {
    if (!model.error || model.error.kind === 'storage') return;
    const timer = setTimeout(model.clearError, 12000);
    return () => clearTimeout(timer);
  }, [model.error]);
  useEffect(() => {
    if (!model.notice || undo.pending) return;
    const timer = setTimeout(() => model.setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [model.notice, undo.pending]);
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    {!opened.current ? <Page><ActivityIndicator color={c.accent} /><T accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>Opening your records...</T><ActionError error={model.error} />{model.error && <Button title="Retry" onPress={() => model.attempt(async () => { await model.reload(); })} />}</Page>
      : !model.preferences.onboarded ? <Animated.View key="welcome" exiting={FadeOut.duration(240)} style={{ flex: 1 }}><Intro /></Animated.View>
        : <NavigationContainer ref={navigation} theme={navTheme} onReady={() => void handleLink()}>
          <Stack.Navigator screenOptions={{ ...translucentHeader(c), headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen name="TripEdit" component={TripEdit} options={({ navigation: nav }) => ({ title: 'Trip', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="ExpenseEdit" component={ExpenseEdit} options={({ navigation: nav }) => ({ title: 'Expense', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="Story" component={StoryScreen} options={storyAvailable
              ? { presentation: 'transparentModal', headerShown: false, animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }
              : { title: 'Trip story' }} />
            <Stack.Screen name="Pro" component={ProScreen} options={({ navigation: nav }) => ({ title: 'Pro', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="AutoLog" component={AutoLog} options={{ title: 'Auto-log' }} />
            <Stack.Screen name="EverydaySetup" component={EverydaySetupScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="EverydayBackground" component={EverydayBackgroundScreen} options={({ navigation: nav }) => ({ title: 'Background', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="Piggy" component={Piggy} options={{ title: 'Piggybank' }} />
            <Stack.Screen name="PiggyEdit" component={PiggyEdit} options={({ navigation: nav }) => ({ title: 'Piggybank', presentation: 'modal', unstable_headerLeftItems: () => [closeItem(nav.goBack)] })} />
            <Stack.Screen name="Rates" component={RatesScreen} options={{ title: 'Rates' }} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
          </Stack.Navigator>
        </NavigationContainer>}
    {/* Clears the floating tab bar and its rate accessory. */}
    <View style={{ position: 'absolute', bottom: insets.bottom + 120, left: 0, right: 0, gap: 10, pointerEvents: 'box-none' }}>
      {!!model.error && <Toast tone="error" kind={model.error.kind} onDismiss={model.clearError}
        action={model.error.retry && { title: 'Try again', onPress: () => { const retry = model.error!.retry!; model.clearError(); retry(); } }}>
        <T accessibilityRole="alert" style={{ fontWeight: '700' }}>{model.error.title}</T>
        <T style={s.muted}>{model.error.message}</T>
        {model.error.kind !== 'input' && <T style={[s.muted, { fontSize: 11 }]}>Ref {model.error.code}</T>}
      </Toast>}
      {model.notice && <Toast tone="notice" onDismiss={() => model.setNotice(null)}
        action={model.notice.undo ? { title: 'Undo', pending: undo.pending, onPress: () => void undo.run(async () => {
          const record = model.notice?.undo;
          if (!record) return;
          await model.save(record); model.setNotice(null); void model.syncNow();
        }) } : undefined}>
        <T accessibilityLiveRegion="polite" style={{ fontWeight: '600' }}>{model.notice.text}</T>
      </Toast>}
      <ActionError error={undo.error} />
    </View>
    <LaunchSplash decision={launch} ready={model.ready || !!model.error} home={model.preferences.home} />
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
      {(fontsLoaded || fontError) ? <ModelProvider><AppContent /></ModelProvider>
        // Same black as the native launch screen, so the splash takes over without a flash.
        : <View style={{ flex: 1, backgroundColor: '#000' }} />}
    </View>
  </View>;
}
