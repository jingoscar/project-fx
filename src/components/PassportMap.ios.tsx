import React, { useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Keyboard, Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Canvas, DashPathEffect, Group, Path } from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { countries, countryCodes, type CountryCode } from '../data/world';
import { formatDay, tripCountries, type Trip } from '../domain';
import { UserError } from '../errors';
import { useModelContext } from '../model';
import { navigation, openNewTrip } from '../navigation';
import { useAction } from '../useAction';
import { ActionError, Button, DarkSurface, Field, Icon, PendingStatus, Press, T, haptic, useTheme } from '../ui';
import { ParticleField, useParticleField } from '../particles/ParticleField';
import type { Pool } from '../particles/engine';
import { constrainMap, fitMap, focusMap, latestTripCountry, mapPoint, mixCamera, zoomMap, type MapRect } from '../particles/mapGeometry';
import { MAP_PARTICLES, countryPath, hitCountry, worldPath, worldPool } from '../particles/world';
import { focusGlobe, globeCamera, globePool } from '../particles/globeGeometry';
import { GlobeCanvas, globeAvailable } from './GlobeCanvas';
import { Flag } from './Flag';
import type { PassportMapProps } from './PassportMap';

const ease = Easing.bezier(0.77, 0, 0.175, 1);
const countryOrder = [...countryCodes].sort((a, b) => countries[a].name.localeCompare(countries[b].name));
type Scene = ReturnType<typeof useParticleField>;

export function PassportMap({ visited, planned, trips }: PassportMapProps) {
  const model = useModelContext();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [width, setWidth] = useState(0);
  const [source, setSource] = useState<MapRect | null>(null);
  const [covered, setCovered] = useState(false);
  const [settled, setSettled] = useState(false);
  const [pressed, setPressed] = useState(false);
  const preview = useRef<View>(null);
  const available = useRef(true);
  const opening = useAction();
  const pool = useSharedValue<Pool | null>(null);
  const scene = useParticleField(pool, MAP_PARTICLES, false, !focused || !active || settled, 3);
  const key = JSON.stringify([visited, planned]);
  const latest = latestTripCountry(trips);
  const previewFocus = focusGlobe(latest);
  useEffect(() => {
    pool.set(globeAvailable ? globePool(visited, planned, previewFocus, (pool.get()?.version ?? 0) + 1) :
      worldPool(visited, planned, (pool.get()?.version ?? 0) + 1));
  }, [key, pool, latest]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    available.current = focused && model.pro && model.entitlementReady;
    if (!focused || !model.pro || !model.entitlementReady) { setSource(null); setCovered(false); setSettled(false); }
    return () => { available.current = false; };
  }, [focused, model.pro, model.entitlementReady]);

  const open = () => opening.run(async () => {
    if (!model.pro || !model.entitlementReady) return;
    const rect = await new Promise<MapRect>((resolve, reject) => {
      if (!preview.current) { reject(new UserError('The map is not ready yet. Please try again.')); return; }
      preview.current.measureInWindow((x, y, w, h) => {
        if (!(w > 0 && h > 0) || ![x, y, w, h].every(Number.isFinite)) {
          reject(new UserError('The map could not open. Please try again.'));
        } else resolve({ x, y, width: w, height: h });
      });
    });
    if (!available.current) return;
    haptic('tap');
    setSource(rect);
  });
  const card = (globeAvailable ? globeCamera : fitMap)({ x: 0, y: 0, width, height: 170 });
  return <>
    <View ref={preview} collapsable={false} onLayout={e => setWidth(e.nativeEvent.layout.width)}
      style={{ height: 170, opacity: covered ? 0 : pressed ? 0.7 : 1 }}>
      <Press scale={1} style={{ flex: 1 }} testID="passport-map-open" disabled={opening.pending || !!source}
        accessibilityRole="button" accessibilityLabel="Explore your world map"
        accessibilityHint={globeAvailable ? 'Opens a 3D globe. Rotate, pinch to zoom, or find a country to see its trips.' : 'Opens a full-screen map. Zoom, pan, or choose a country to see its trips.'}
        onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} onPress={open}>
        {GlobeCanvas ? <GlobeCanvas style={{ flex: 1 }} pointerEvents="none" interactive={false}
          state={JSON.stringify({ visited: Object.fromEntries(visited), planned, selected: null })} focus={JSON.stringify(previewFocus)}
          reducedMotion={reduced} paused={!focused || !active || covered} accessibilityElementsHidden
          onError={e => model.setError(new UserError(e.nativeEvent.message))} /> : <Canvas style={{ flex: 1 }} accessibilityElementsHidden>
          <Group transform={[{ translateX: card.x }, { translateY: card.y }, { scale: card.scale }]}>
            <ParticleField scene={scene} />
          </Group>
        </Canvas>}
        <View pointerEvents="none" style={styles.expand}><Icon name="arrow.up.left.and.arrow.down.right" size={16} color="#fff" /></View>
      </Press>
    </View>
    <ActionError error={opening.error} />
    {!globeAvailable && <T style={{ opacity: 0.6 }}>Rebuild the iOS app for the 3D globe. The flat map remains available.</T>}
    {source && model.pro && model.entitlementReady && <MapOverlay scene={scene} pool={pool} source={source} trips={trips}
      visited={visited} planned={planned} onCover={setCovered} onSettled={setSettled}
      onDismiss={() => { setSource(null); setCovered(false); setSettled(false); }} />}
  </>;
}

function MapOverlay({ scene, pool, source, trips, visited, planned, onCover, onSettled, onDismiss }: {
  scene: Scene; pool: SharedValue<Pool | null>; source: MapRect; trips: Trip[]; visited: PassportMapProps['visited']; planned: CountryCode[];
  onCover: (covered: boolean) => void; onSettled: (settled: boolean) => void; onDismiss: () => void;
}) {
  const model = useModelContext();
  const { s } = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(false);
  const [selected, setSelected] = useState<CountryCode | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const latest = latestTripCountry(trips);
  // Opens matching the card's globe, then eases closer once the particles have handed off.
  const [globeFocus, setGlobeFocus] = useState(() => focusGlobe(latest));
  const [settledOpen, setSettledOpen] = useState(false);
  const openingTrip = useAction('storage');
  const pendingNavigation = useRef<(() => void) | null>(null);
  const closingRef = useRef(false);
  const started = useRef(false);
  const progress = useSharedValue(0);
  const vectorOpacity = useSharedValue(reduced ? 1 : 0);
  const particleOpacity = useDerivedValue(() => reduced ? 0 : 1 - vectorOpacity.get());
  const visitedCodes = visited.map(([code]) => code);
  const viewport: MapRect = { x: 16, y: insets.top + 112, width: window.width - 32,
    height: Math.max(100, window.height - insets.top - insets.bottom - 330) };
  // Full-width stage centred on the viewport and taller than the screen, so a zoomed globe never meets a hard edge.
  const centerY = viewport.y + viewport.height / 2;
  const reach = Math.max(centerY, window.height - centerY);
  const stage: MapRect = { x: 0, y: centerY - reach, width: window.width, height: 2 * reach };
  const stageRect = useSharedValue(stage);
  const origin = useSharedValue(globeAvailable ? globeCamera(source) : fitMap(source));
  const initialCamera = globeAvailable ? globeCamera(stage) : focusMap(latest, viewport);
  const camera = useSharedValue(initialCamera);
  const pinchStart = useSharedValue({ camera: initialCamera, anchor: { x: 0, y: 0 } });
  const pinching = useSharedValue(false);
  const reform = () => pool.modify(p => {
    'worklet';
    if (p) p.version++;
    return p;
  });
  const finishOpen = () => {
    if (closingRef.current) return;
    onSettled(true);
    setSettledOpen(true);
    if (globeAvailable && latest) setGlobeFocus(current => focusGlobe(latest, 1.4, current.request + 1));
  };
  useEffect(() => {
    if (!shown || started.current) return;
    started.current = true;
    reform();
    progress.set(withTiming(1, { duration: reduced ? 180 : 280, easing: ease, reduceMotion: ReduceMotion.Never }, finished => {
      if (finished) scheduleOnRN(finishOpen);
    }));
    if (!reduced) vectorOpacity.set(withDelay(160, withTiming(1, { duration: 120, easing: Easing.linear, reduceMotion: ReduceMotion.Never })));
  }, [shown, reduced]);
  useEffect(() => {
    stageRect.set(stage);
    camera.set(globeAvailable ? globeCamera(stage) : constrainMap(camera.get(), viewport));
  }, [window.width, window.height, insets.top, insets.bottom]);
  useEffect(() => {
    closingRef.current = false;
    return () => {
      closingRef.current = true;
      cancelAnimation(progress); cancelAnimation(vectorOpacity); cancelAnimation(camera);
    };
  }, []);
  const globeRect = useDerivedValue(() => {
    const to = stageRect.get(), p = reduced ? 1 : progress.get();
    return { x: source.x + (to.x - source.x) * p, y: source.y + (to.y - source.y) * p,
      width: source.width + (to.width - source.width) * p, height: source.height + (to.height - source.height) * p };
  });
  const frame = useDerivedValue(() => globeAvailable ? globeCamera(globeRect.get()) :
    reduced ? camera.get() : mixCamera(origin.get(), camera.get(), progress.get()));
  const transform = useDerivedValue(() => {
    const current = frame.get();
    return [{ translateX: current.x }, { translateY: current.y }, { scale: current.scale }];
  });
  const chrome = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const canvasStyle = useAnimatedStyle(() => ({ opacity: reduced ? progress.get() : 1 }));
  const globeStyle = useAnimatedStyle(() => {
    const rect = globeRect.get();
    return { position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height,
      opacity: vectorOpacity.get() * (reduced ? progress.get() : 1) };
  });
  const borderWidth = useDerivedValue(() => 0.6 / frame.get().scale);
  const outlineWidth = useDerivedValue(() => 1.5 / frame.get().scale);
  const dashIntervals = useDerivedValue(() => [4 / frame.get().scale, 3 / frame.get().scale]);
  const finishClose = () => { onCover(false); setVisible(false); };
  function close(after?: () => void) {
    if (closingRef.current) return;
    Keyboard.dismiss();
    closingRef.current = true;
    setClosing(true);
    onSettled(false);
    if (globeAvailable) setGlobeFocus(current => focusGlobe(latest, 1, current.request + 1));
    pendingNavigation.current = after ?? null;
    cancelAnimation(camera);
    cancelAnimation(vectorOpacity);
    if (!reduced) vectorOpacity.set(withTiming(0, { duration: 120, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    reform();
    progress.set(withTiming(0, { duration: reduced ? 150 : 240, easing: ease, reduceMotion: ReduceMotion.Never }, finished => {
      if (finished) scheduleOnRN(finishClose);
    }));
  }
  const requestClose = () => { if (!openingTrip.pending) close(); };
  function select(code: CountryCode | null) {
    setSelected(code);
    if (code) haptic('select');
  }
  function tap(x: number, y: number, scale: number) {
    select(hitCountry(x, y, scale, [...visitedCodes, ...planned, ...selected ? [selected] : []]));
  }
  function choose(code: CountryCode) {
    Keyboard.dismiss();
    setChoosing(false);
    setQuery('');
    select(code);
    if (globeAvailable) setGlobeFocus(current => focusGlobe(code, 1.8, current.request + 1));
    else camera.set(focusMap(code, viewport));
  }
  const enabled = !globeAvailable && shown && !closing && !choosing;
  const settle = () => {
    'worklet';
    camera.set(withSpring(constrainMap(camera.get(), viewport), { duration: 400, dampingRatio: 1 }));
  };
  const pan = Gesture.Pan().enabled(enabled).maxPointers(1).minDistance(6)
    .onBegin(() => { cancelAnimation(camera); })
    .onChange(e => {
      if (pinching.get() || e.numberOfPointers !== 1 || progress.get() < 1) return;
      const current = camera.get();
      const next = { ...current, x: current.x + e.changeX, y: current.y + e.changeY };
      const bounded = constrainMap(next, viewport);
      camera.set({ ...next, x: bounded.x + (next.x - bounded.x) * 0.35, y: bounded.y + (next.y - bounded.y) * 0.35 });
    })
    .onFinalize(() => { if (!pinching.get()) settle(); });
  const pinch = Gesture.Pinch().enabled(enabled)
    .onStart(e => {
      cancelAnimation(camera);
      pinching.set(true);
      pinchStart.set({ camera: camera.get(), anchor: { x: e.focalX, y: e.focalY } });
    })
    .onUpdate(e => {
      if (progress.get() < 1) return;
      const start = pinchStart.get();
      camera.set(zoomMap(start.camera, e.scale, start.anchor, { x: e.focalX, y: e.focalY }, viewport));
    })
    .onFinalize(() => { pinching.set(false); settle(); });
  const touch = Gesture.Tap().enabled(enabled).maxDistance(6)
    .onEnd((e, success) => {
      if (!success || progress.get() < 1) return;
      const frame = camera.get();
      const point = mapPoint(e.x, e.y, frame);
      scheduleOnRN(tap, point.x, point.y, frame.scale);
    });
  const gestures = Gesture.Race(Gesture.Simultaneous(pan, pinch), touch);
  const associated = selected ? trips.filter(trip => !trip.deleted && tripCountries(trip).includes(selected)) : [];
  const status = selected && visitedCodes.includes(selected) ? 'Visited' : selected && planned.includes(selected) ? 'Planned' : 'Not visited yet';
  return <Modal visible={visible} transparent animationType="none" presentationStyle="overFullScreen" supportedOrientations={['portrait']}
    onShow={() => { onCover(true); setShown(true); }} onRequestClose={requestClose} onDismiss={() => {
      const next = pendingNavigation.current;
      pendingNavigation.current = null;
      onDismiss();
      next?.();
    }}>
    <GestureHandlerRootView style={{ flex: 1 }} accessibilityViewIsModal onAccessibilityEscape={requestClose} testID="passport-map-fullscreen">
      <DarkSurface>
        <StatusBar style="light" />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#0A0A0C' }, chrome]} />
        {GlobeCanvas && <Animated.View style={globeStyle} pointerEvents={settledOpen && !closing && !choosing ? 'auto' : 'none'}>
          <GlobeCanvas style={{ flex: 1 }} interactive={settledOpen && !closing && !choosing}
            paused={!shown || closing || choosing} reducedMotion={reduced}
            state={JSON.stringify({ visited: Object.fromEntries(visited), planned, selected })}
            focus={JSON.stringify(globeFocus)} accessibilityElementsHidden
            onCountry={e => {
              const code = e.nativeEvent.code;
              const country = countryCodes.find(candidate => candidate === code);
              if (!code) select(null);
              else if (country) select(country);
              else model.setError(new UserError('This country could not be selected. Please use Find a country.'));
            }}
            onError={e => model.setError(new UserError(e.nativeEvent.message))} />
        </Animated.View>}
        <GestureDetector gesture={gestures}>
          <Animated.View style={[StyleSheet.absoluteFill, canvasStyle]} accessibilityElementsHidden pointerEvents={globeAvailable ? 'none' : 'auto'}>
            <Canvas style={{ flex: 1 }} pointerEvents={globeAvailable ? 'none' : 'auto'}>
              <Group transform={transform}>
                <Group opacity={particleOpacity}><ParticleField scene={scene} /></Group>
                {!globeAvailable && <Group opacity={vectorOpacity} antiAlias>
                  <Path path={worldPath()} color="rgba(255,255,255,0.12)" />
                  {visited.map(([code, color]) => <Path key={code} path={countryPath(code)} color={color} />)}
                  <Path path={worldPath()} color="rgba(255,255,255,0.18)" style="stroke" strokeWidth={borderWidth} />
                  {planned.filter(code => !visitedCodes.includes(code)).map(code => <Path key={code}
                    path={countryPath(code)} color="#fff" style="stroke" strokeWidth={outlineWidth}>
                    <DashPathEffect intervals={dashIntervals} />
                  </Path>)}
                  {selected && !closing && <Path path={countryPath(selected)} color="#fff" style="stroke" strokeWidth={outlineWidth} />}
                </Group>}
              </Group>
            </Canvas>
          </Animated.View>
        </GestureDetector>
        <Animated.View pointerEvents={closing ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, chrome]}>
          <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
            <T accessibilityRole="header" style={[s.heading, { flex: 1 }]}>Your world.</T>
            <Press accessibilityRole="button" accessibilityLabel="Close map" testID="passport-map-close" disabled={openingTrip.pending}
              onPress={requestClose}><View style={styles.iconButton}><Icon name="xmark" color="#fff" /></View></Press>
          </View>
          {!choosing && <>
            <View style={styles.searchButton}>
              <Button secondary title="Find a country" icon="magnifyingglass" disabled={openingTrip.pending}
                onPress={() => setChoosing(true)} />
            </View>
            <View style={[styles.bottom, { bottom: insets.bottom + 16, maxHeight: window.height * 0.4 }]}>
              {selected ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.details}>
                <View style={s.row}>
                  <Flag code={selected} size={30} />
                  <T accessibilityRole="header" style={[s.heading, { flex: 1 }]}>{countries[selected].name}</T>
                  <Press accessibilityRole="button" accessibilityLabel="Clear selected country"
                    onPress={() => select(null)}><View style={styles.iconButton}><Icon name="xmark" size={16} /></View></Press>
                </View>
                <T style={s.muted}>{status} / {associated.length} {associated.length === 1 ? 'trip' : 'trips'}</T>
                {openingTrip.pending && <PendingStatus label="Opening trip..." />}
                <ActionError error={openingTrip.error} />
                {associated.map(trip => <Press key={trip.id} accessibilityRole="button" accessibilityLabel={`Open ${trip.name}`}
                  disabled={openingTrip.pending} onPress={() => openingTrip.run(async () => {
                    await model.updatePreferences({ activeTrip: trip.id, source: trip.source, ledger: 'trip' });
                    // Finish the native modal dismissal before asking navigation to present another screen.
                    close(() => navigation.navigate('Main', { screen: 'Trip' }));
                  })} style={styles.trip}>
                  <T style={{ fontWeight: '600' }}>{trip.name}</T>
                  <T style={s.muted}>{`${formatDay(trip.start)} - ${formatDay(trip.end)}`}</T>
                </Press>)}
                {!associated.length && <T style={s.muted}>No trips here yet.</T>}
                <Button title={`Start a trip to ${countries[selected].name}`} icon="plus" disabled={openingTrip.pending}
                  onPress={() => close(() => {
                    if (model.canCreateTrip && model.entitlementReady) navigation.navigate('TripEdit', { countries: [selected] });
                    else openNewTrip(model.canCreateTrip, model.entitlementReady);
                  })} />
              </ScrollView> : <T style={[s.muted, { textAlign: 'center' }]}>{globeAvailable ? 'Drag to rotate. Pinch to explore. Tap a country.' : 'Pinch to explore. Tap a country.'}{'\n'}Color marks visited places; outlines mark planned trips.</T>}
            </View>
          </>}
          {choosing && <View style={[styles.chooser, { top: insets.top + 68, bottom: insets.bottom + 12 }]}>
            <Button secondary title="Back to map" onPress={() => { Keyboard.dismiss(); setChoosing(false); setQuery(''); }} />
            <Field label="Search countries" value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" />
            <FlatList data={countryOrder.filter(code => countries[code].name.toLowerCase().includes(query.trim().toLowerCase()))}
              keyExtractor={code => code} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
              ListEmptyComponent={<T style={s.muted}>No countries found.</T>}
              renderItem={({ item: code }) => <Press accessibilityRole="button" accessibilityLabel={`Select ${countries[code].name}`}
                style={styles.country} onPress={() => choose(code)}>
                <View style={[s.row, { justifyContent: 'flex-start' }]}><Flag code={code} size={24} /><T style={{ flex: 1 }}>{countries[code].name}</T></View>
              </Press>} />
          </View>}
        </Animated.View>
      </DarkSurface>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  expand: { position: 'absolute', right: 0, bottom: 0, padding: 8, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)' },
  searchButton: { alignSelf: 'flex-start', marginHorizontal: 20, marginTop: 12 },
  bottom: { position: 'absolute', left: 16, right: 16 },
  details: { padding: 18, gap: 12, borderRadius: 24, backgroundColor: '#1A1A1C' },
  trip: { paddingVertical: 12, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.16)' },
  chooser: { position: 'absolute', left: 16, right: 16, gap: 12, padding: 12, borderRadius: 24, backgroundColor: '#0A0A0C' },
  country: { padding: 14, minHeight: 48 },
});
