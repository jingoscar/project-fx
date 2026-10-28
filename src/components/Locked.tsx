import React from 'react';
import { navigation } from '../navigation';
import { Button, Hero, Label, Orbit, Page, T, Title, useTheme } from '../ui';

export const proPitch = 'The converter is always free. Pro is a one-time purchase that unlocks trips, expense logging, your passport and world map, trip stories and exports.';

export function Locked({ title, headline }: { title: string; headline: string }) {
  const { s } = useTheme();
  return <Page><Title>{title}</Title>
    <Hero><Label light>PocketFX Pro</Label><Orbit height={130} /><T style={[s.title, s.white, { fontSize: 28, lineHeight: 34 }]}>{headline}</T></Hero>
    <T style={s.muted}>{proPitch}</T>
    <Button title="Unlock Pro" icon="sparkles" onPress={() => navigation.navigate('Pro')} />
  </Page>;
}
