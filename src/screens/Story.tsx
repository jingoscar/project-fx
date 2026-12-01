import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { travelNative } from '../../modules/travel-native';
import { localDate, type Trip } from '../domain';
import { UserError, report } from '../errors';
import { useModelContext } from '../model';
import type { Routes } from '../navigation';
import { storyScenes } from '../story';
import { shareStory } from '../services/storyExport';
import { useAction } from '../useAction';
import { ActionError, Button, DarkSurface, Icon, Page, PendingStatus, Press, T, Toggle, haptic, useTheme } from '../ui';
import { AnimatedStoryCanvas, storyAvailable } from '../components/StoryCanvas';
import { StoryScreen as LegacyStoryScreen } from './Premium';

type Props = NativeStackScreenProps<Routes, 'Story'>;
const ease = Easing.bezier(0.77, 0, 0.175, 1);
export function StoryScreen(props: Props) {
  const model = useModelContext();
  if (!storyAvailable) return <LegacyStoryScreen {...props} />;
  const trip = model.records.find((r): r is Trip => r.kind === 'trip' && !r.deleted && r.id === props.route.params.tripId);
  if (!model.entitlementReady || !model.pro || !trip) return <Page>
    <T>{!model.entitlementReady ? 'Checking your purchase...' : !model.pro ? 'Trip replay is part of Pro.' : 'This trip is no longer available.'}</T>
    <ActionError error={model.entitlementError} />
    {model.entitlementError && <Button title="Retry" onPress={model.reconcilePro} />}
    <Button title="Close replay" onPress={() => props.navigation.goBack()} />
  </Page>;
  return <StoryPlayer key={`${model.namespace}:${trip.id}`} {...props} trip={trip} />;
}

function StoryPlayer({ trip, route, navigation }: Props & { trip: Trip }) {
  const model = useModelContext();
  const { s } = useTheme();
  const size = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [snapshot] = useState(() => ({ trip, records: model.records, today: localDate() }));
  const [chapter, setChapter] = useState(0);
  const [preview, setPreview] = useState(route.params.share ?? false);
  const [showAmounts, setShowAmounts] = useState(true);
  const [holding, setHolding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [reader, setReader] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(insets.top + 77);
  const [footerHeight, setFooterHeight] = useState(320);
  const alive = useRef(true);
  const closingRef = useRef(false);
  const exporting = useRef(false);
  const sharingCancelled = useRef(false);
  const activeRef = useRef(active);
  const playbackEpoch = useRef(0);
  const sharing = useAction();
  const cancelling = useAction();
  const scenes = useMemo(() => storyScenes(snapshot.trip, snapshot.records, showAmounts, snapshot.today), [snapshot, showAmounts]);
  const scene = scenes[chapter];
  const durationMs = scene.durationMs;
  const json = JSON.stringify(scene);
  const progress = useSharedValue(0);
  const playback = useSharedValue(0);
  const drag = useSharedValue(0);
  const origin = route.params.origin ?? { x: 24, y: size.height / 2 - 96, width: 108, height: 192 };
  const shareRect = { x: 20, y: headerHeight + 12, width: size.width - 40,
    height: Math.max(100, size.height - headerHeight - footerHeight - insets.bottom - 36) };
  const fullRect = { x: 0, y: 0, width: size.width, height: size.height };
  const target = useSharedValue(preview ? shareRect : fullRect);
  const paused = !entered || !focused || !active || preview || holding || dragging || closing || sharing.pending || reader;
  const finishEntry = useCallback(() => { if (alive.current && !closingRef.current) setEntered(true); }, []);
  const finishClose = useCallback(() => { if (alive.current) navigation.goBack(); }, [navigation]);
  const advance = useCallback((epoch: number) => {
    if (alive.current && activeRef.current && !closingRef.current && playbackEpoch.current === epoch) {
      setChapter(n => Math.min(scenes.length - 1, n + 1));
    }
  }, [scenes.length]);
  useEffect(() => {
    alive.current = true;
    progress.set(withTiming(1, { duration: reduced ? 180 : 260, easing: ease, reduceMotion: ReduceMotion.Never }, done => {
      if (done) scheduleOnRN(finishEntry);
    }));
    return () => {
      alive.current = false;
      cancelAnimation(progress); cancelAnimation(playback); cancelAnimation(drag); cancelAnimation(target);
      if (exporting.current) void travelNative?.cancelStoryExport?.().catch(report);
    };
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      activeRef.current = state === 'active';
      setActive(activeRef.current);
      if (!activeRef.current && exporting.current) {
        sharingCancelled.current = true;
        void travelNative?.cancelStoryExport?.().catch(report);
      }
    });
    let mounted = true;
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (mounted) setReader(value); }).catch(report);
    const accessibility = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => { mounted = false; subscription.remove(); accessibility.remove(); };
  }, []);
  useEffect(() => {
    target.set(withTiming(preview ? shareRect : fullRect, { duration: reduced ? 0 : 180, easing: ease }));
  }, [preview, size.width, size.height, insets.top, insets.bottom, headerHeight, footerHeight, reduced]);
  useEffect(() => { playback.set(0); }, [chapter, showAmounts]);
  useEffect(() => {
    const epoch = ++playbackEpoch.current;
    scheduleOnUI(() => {
      'worklet';
      // Read remaining time only after queued chapter resets have reached the UI.
      cancelAnimation(playback);
      if (!paused) playback.set(withTiming(1, { duration: Math.max(0, (1 - playback.get()) * durationMs),
        easing: Easing.linear, reduceMotion: ReduceMotion.Never }, done => { if (done) scheduleOnRN(advance, epoch); }));
    });
    return () => { playbackEpoch.current++; cancelAnimation(playback); };
  }, [paused, chapter, showAmounts, durationMs, advance]);
  const surface = useAnimatedStyle(() => {
    const p = progress.get(), rect = target.get();
    return {
      position: 'absolute', left: reduced ? rect.x : origin.x + (rect.x - origin.x) * p,
      top: (reduced ? rect.y : origin.y + (rect.y - origin.y) * p) + (reduced ? 0 : drag.get()),
      width: reduced ? rect.width : origin.width + (rect.width - origin.width) * p,
      height: reduced ? rect.height : origin.height + (rect.height - origin.height) * p,
      borderRadius: preview ? 20 : 16 * (1 - p) + Math.min(24, drag.get() / 8),
      opacity: reduced ? p : Math.min(1, p * 8), overflow: 'hidden',
    };
  });
  const chrome = useAnimatedStyle(() => ({ opacity: progress.get() * Math.max(0, 1 - drag.get() / 280) }));
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: playback.get() }], transformOrigin: 'left' }));
  const close = useCallback(() => {
    if (closingRef.current || exporting.current) return;
    closingRef.current = true;
    setClosing(true); setHolding(false);
    cancelAnimation(playback);
    drag.set(withTiming(0, { duration: reduced ? 0 : 220, easing: ease }));
    progress.set(withTiming(0, { duration: reduced ? 150 : 220, easing: ease, reduceMotion: ReduceMotion.Never }, done => {
      if (done) scheduleOnRN(finishClose);
    }));
  }, [reduced, finishClose]);
  const go = useCallback((index: number) => {
    if (closingRef.current || exporting.current) return;
    const next = Math.max(0, Math.min(scenes.length - 1, index));
    if (next === chapter) return;
    playbackEpoch.current++; cancelAnimation(playback);
    haptic('select'); setHolding(false); setChapter(next);
  }, [scenes.length, chapter]);
  const swipe = useMemo(() => Gesture.Pan().enabled(!preview && !closing && !sharing.pending).maxPointers(1)
    .activeOffsetY(10).failOffsetX([-24, 24])
    .onStart(() => { scheduleOnRN(setDragging, true); cancelAnimation(drag); })
    .onUpdate(e => { drag.set(Math.max(0, e.translationY)); })
    .onEnd(e => {
      if (e.translationY > 100 || (e.translationY > 12 && e.velocityY > 650)) scheduleOnRN(close);
      else drag.set(withSpring(0, { duration: 400, dampingRatio: 1 }));
    })
    .onFinalize((_event, success) => {
      if (!success) drag.set(withSpring(0, { duration: 400, dampingRatio: 1 }));
      scheduleOnRN(setDragging, false); scheduleOnRN(setHolding, false);
    }),
  [preview, closing, sharing.pending, close]);
  const share = (format: 'mp4' | 'png') => sharing.run(async () => {
    if (!model.pro || !model.entitlementReady) throw new UserError('Pro is required to share a story.');
    sharingCancelled.current = false;
    exporting.current = true;
    try { await shareStory(scene, format, reduced, () => alive.current && activeRef.current && !sharingCancelled.current); }
    finally { exporting.current = false; }
  });
  return <DarkSurface>
    <StatusBar style="light" />
    <View style={{ flex: 1 }} accessibilityViewIsModal onAccessibilityEscape={close} testID="story-player">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#09090B' }, chrome]} />
      {AnimatedStoryCanvas && <AnimatedStoryCanvas scene={json} playing={!paused} poster={preview || reader} reducedMotion={reduced}
        style={surface} pointerEvents="none" accessibilityElementsHidden onError={e => model.setError(new UserError(e.nativeEvent.message))} />}
      {!preview && <GestureDetector gesture={swipe}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} delayLongPress={200}
          onPressIn={() => setHolding(true)} onPressOut={() => setHolding(false)} onLongPress={() => {}}
          onPress={e => go(chapter + (e.nativeEvent.locationX < size.width / 2 ? -1 : 1))} />
      </GestureDetector>}
      <Animated.View pointerEvents={closing ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, chrome]}>
        <View onLayout={e => setHeaderHeight(e.nativeEvent.layout.height)}
          style={{ paddingTop: insets.top + 12, paddingBottom: 8, paddingHorizontal: 20, gap: 10, backgroundColor: 'rgba(9,9,11,0.66)' }}>
          <View style={{ flexDirection: 'row', gap: 5 }} accessibilityLabel={`Chapter ${chapter + 1} of ${scenes.length}`}>
            {scenes.map((_, index) => <View key={index} style={styles.track}>
              {index === chapter ? <Animated.View style={[styles.fill, fill]} /> : index < chapter ? <View style={styles.fill} /> : null}
            </View>)}
          </View>
          <View style={styles.row}>
            <T numberOfLines={1} style={{ color: '#fff', fontWeight: '700', flex: 1 }}>{preview ? 'Ready for your story?' : trip.name}</T>
            <Press accessibilityRole="button" accessibilityLabel="Close replay" testID="story-close" onPress={close} disabled={sharing.pending}>
              <View style={styles.icon}><Icon name="xmark" color="#fff" /></View>
            </Press>
          </View>
        </View>
        <View accessible accessibilityRole="text" accessibilityLabel={`${scene.hook}. ${scene.reveal}. ${scene.items.map(item => `${item.label}: ${item.value}`).join('. ')}. ${scene.payoff}. ${scene.detail}. ${scene.footnote}`}
          pointerEvents="none" style={styles.accessibilityText} />
        <ScrollView onLayout={e => setFooterHeight(e.nativeEvent.layout.height)}
          style={[styles.footer, { bottom: insets.bottom + 12, maxHeight: Math.max(100, size.height - headerHeight - insets.bottom - 160) }]}
          contentContainerStyle={{ gap: 10, padding: 12 }}>
          <View style={styles.row}>
            <Press accessibilityRole="button" accessibilityLabel="Previous story" disabled={chapter === 0 || sharing.pending} onPress={() => go(chapter - 1)}>
              <View style={styles.icon}><Icon name="chevron.left" color="#fff" /></View>
            </Press>
            <T style={{ flex: 1, color: '#fff', textAlign: 'center' }}>{chapter + 1} / {scenes.length}{preview ? ` · ${durationMs / 1000}-second clip` : ' · Hold to pause'}</T>
            <Press accessibilityRole="button" accessibilityLabel={chapter === scenes.length - 1 ? 'Replay stories' : 'Next story'}
              disabled={sharing.pending} onPress={() => go(chapter === scenes.length - 1 ? 0 : chapter + 1)}>
              <View style={styles.icon}><Icon name={chapter === scenes.length - 1 ? 'arrow.counterclockwise' : 'chevron.right'} color="#fff" /></View>
            </Press>
          </View>
          {preview ? <>
            <View style={styles.row}><T style={{ flex: 1, color: '#fff' }}>Include spending amounts</T>
              <Toggle accessibilityLabel="Include spending amounts" value={showAmounts} disabled={sharing.pending} onValueChange={setShowAmounts} /></View>
            <T style={[s.small, { color: '#D5D5DA' }]}>Shares this chapter only. Trip name, destinations, relative trip days, categories and percentages may appear. {showAmounts ? 'Amounts are included.' : 'Amounts are hidden.'} Transaction names and exact dates stay private.</T>
            {reduced && <T style={[s.small, { color: '#D5D5DA' }]}>Reduce Motion is on. Exports use the still composition.</T>}
            <View style={styles.row}>
              <View style={{ flex: 1 }}><Button title="Share clip" icon="play.rectangle" disabled={sharing.pending} onPress={() => share('mp4')} /></View>
              <View style={{ flex: 1 }}><Button secondary title="Share image" icon="photo" disabled={sharing.pending} onPress={() => share('png')} /></View>
            </View>
            {!sharing.pending && <Button secondary title="Back to replay" onPress={() => setPreview(false)} />}
          </> : <Button title="Share this chapter" icon="square.and.arrow.up" onPress={() => setPreview(true)} />}
          {sharing.pending && <>
            <PendingStatus label="Preparing your story for sharing..." />
            <Button secondary title="Cancel export" disabled={cancelling.pending} onPress={() => cancelling.run(async () => {
              sharingCancelled.current = true;
              await travelNative?.cancelStoryExport?.();
            })} />
          </>}
          <ActionError error={sharing.error ?? cancelling.error} />
        </ScrollView>
      </Animated.View>
    </View>
  </DarkSurface>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { height: 3, flex: 1, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#fff' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.2)' },
  footer: { position: 'absolute', left: 20, right: 20, borderRadius: 24, backgroundColor: 'rgba(9,9,11,0.78)' },
  accessibilityText: { position: 'absolute', top: '25%', left: 20, right: 20, height: '45%' },
});
