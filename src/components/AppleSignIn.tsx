import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import { useModelContext } from '../model';
import { accountConfigured, signIn } from '../services/account';
import { useTheme } from '../ui';

export const canPromoteSignIn = (namespace: string) => accountConfigured && namespace === 'guest';

// Signs in, then brings this device's guest trips into the account so nothing is left behind.
export function AppleSignIn({ outline = false, onSignedIn }: { outline?: boolean; onSignedIn?: (id: string) => Promise<unknown> }) {
  const model = useModelContext();
  const { dark } = useTheme();
  const [pending, setPending] = useState(false);
  const style = outline ? Apple.AppleAuthenticationButtonStyle.BLACK : dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK;
  const button = <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.CONTINUE} buttonStyle={style} cornerRadius={28} style={{ height: 52 }}
    onPress={() => { setPending(true); void model.attempt(async () => {
      const id = await signIn();
      await onSignedIn?.(id);
      await model.reload(); await model.syncNow();
    }, 'auth').finally(() => setPending(false)); }} />;
  // The native button can't show progress, so a spinner covers it while the account loads and syncs.
  return <View pointerEvents={pending ? 'none' : 'auto'} accessibilityState={{ busy: pending }}
    style={outline ? { borderRadius: 28, borderCurve: 'continuous', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' } : undefined}>
    <View style={{ opacity: pending ? 0.4 : 1 }}>{button}</View>
    {pending && <ActivityIndicator style={StyleSheet.absoluteFill} color={outline || !dark ? '#fff' : '#000'} />}
  </View>;
}
