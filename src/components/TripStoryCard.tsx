import React, { useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import type { Trip } from '../domain';
import { UserError } from '../errors';
import { useModelContext } from '../model';
import { navigation } from '../navigation';
import { storyScenes } from '../story';
import { useAction } from '../useAction';
import { ActionError, Button, Hero, Icon, Label, Press, ProTag, T, haptic, useTheme } from '../ui';
import { StoryCanvas, storyAvailable } from './StoryCanvas';

export function TripStoryCard({ trip }: { trip: Trip }) {
  const model = useModelContext();
  const { s } = useTheme();
  const preview = useRef<View>(null);
  const opening = useAction();
  const scenes = useMemo(() => storyScenes(trip, model.records), [trip, model.records]);
  const cover = JSON.stringify(scenes[0]);
  const open = (share = false) => opening.run(async () => {
    if (!model.pro && model.entitlementReady) { navigation.navigate('Pro', { reason: 'story' }); return; }
    if (!storyAvailable) { navigation.navigate('Story', { tripId: trip.id }); return; }
    const origin = await new Promise<{ x: number; y: number; width: number; height: number }>((resolve, reject) => {
      if (!preview.current) { reject(new UserError('The replay is not ready yet. Please try again.')); return; }
      preview.current.measureInWindow((x, y, width, height) => {
        if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
          reject(new UserError('The replay could not open. Please try again.'));
        } else resolve({ x, y, width, height });
      });
    });
    haptic('select');
    navigation.navigate('Story', { tripId: trip.id, share, origin });
  });
  return <View style={{ gap: 12 }}>
    <Press accessibilityRole="button" accessibilityLabel="Replay your trip story" disabled={opening.pending} onPress={() => open()}>
      <Hero style={[s.row, { padding: 18, gap: 18 }]}>
        <View style={{ flex: 1, gap: 10 }}>
          <View style={[s.row, { justifyContent: 'flex-start' }]}><Label light>Trip replay</Label>{!model.pro && <ProTag light />}</View>
          <T style={[s.heading, s.white]}>Your trip.{'\n'}Director's cut.</T>
          <T style={s.white} numberOfLines={2}>{trip.name}</T>
          {storyAvailable && <T style={s.white}>{scenes.length} short films, made from your log.</T>}
        </View>
        <View ref={preview} collapsable={false} style={{ width: 108, height: 192, borderRadius: 16, overflow: 'hidden', backgroundColor: '#C6F447' }}>
          {StoryCanvas ? <StoryCanvas scene={cover} poster playing={false} reducedMotion style={{ flex: 1 }} pointerEvents="none"
            accessibilityElementsHidden onError={e => model.setError(new UserError(e.nativeEvent.message))} /> :
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play.circle.fill" size={40} color="#152007" /></View>}
        </View>
      </Hero>
    </Press>
    <View style={s.row}>
      <View style={{ flex: 1 }}><Button secondary title="Replay" icon="play.fill" disabled={opening.pending} onPress={() => open()} /></View>
      <View style={{ flex: 1 }}><Button title="Share a chapter" icon="square.and.arrow.up" disabled={opening.pending} onPress={() => open(true)} /></View>
    </View>
    {!storyAvailable && Platform.OS === 'ios' && <T style={s.muted}>Rebuild the iOS app for the new mini-film stories. The existing replay and image sharing remain available.</T>}
    <ActionError error={opening.error} />
  </View>;
}
