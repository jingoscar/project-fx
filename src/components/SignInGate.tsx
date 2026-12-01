import React from 'react';
import { View } from 'react-native';
import { useModelContext } from '../model';
import { accountConfigured } from '../services/account';
import { Badge, Card, Page, T, useTheme } from '../ui';
import { AppleSignIn } from './AppleSignIn';
import { ScreenHeader } from './ScreenHeader';

// Keeping records needs an account; Convert stays open to everyone. The screen behind the gate appears as soon
// as sign-in finishes, without navigating anywhere.
export function SignInGate({ title }: { title: string }) {
  const { s } = useTheme();
  return <Page><ScreenHeader title={title} notifications />
    <Card style={{ gap: 14 }}>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
        <Badge icon="person.crop.circle.badge.checkmark" />
        <T accessibilityRole="header" style={[s.heading, { flex: 1 }]}>Sign in to keep records</T>
      </View>
      <T>Trips, expenses, your Everyday ledger and piggybanks are kept in your account, so they're backed up and ready on whichever iPhone you sign in to.</T>
      {accountConfigured ? <AppleSignIn /> : <T style={s.muted}>Sign in needs an iOS build with your Supabase project configured.</T>}
      <T style={s.muted}>Converting prices works without an account. One iPhone uses your account at a time: signing in here signs out any other.</T>
    </Card>
  </Page>;
}
export function signedInOnly<P extends object>(Screen: React.ComponentType<P>, title: string) {
  function Gated(props: P) {
    const model = useModelContext();
    return model.signedIn ? <Screen {...props} /> : <SignInGate title={title} />;
  }
  Gated.displayName = `SignedInOnly(${Screen.displayName ?? Screen.name})`;
  return Gated;
}
