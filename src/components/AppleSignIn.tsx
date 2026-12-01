import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import { useModelContext } from '../model';
import { accountConfigured, signIn } from '../services/account';
import { ActionError, useTheme } from '../ui';
import { useAction } from '../useAction';

export const canPromoteSignIn = (namespace: string) => accountConfigured && namespace === 'guest';

// Signs in (signing out any other iPhone on this account), opens the account and syncs it.
export function AppleSignIn({ outline = false, onSignedIn, onPendingChange }: { outline?: boolean; onSignedIn?: (id: string) => Promise<unknown>; onPendingChange?: (pending: boolean) => void }) {
  const model = useModelContext();
  const { dark } = useTheme();
  const action = useAction('auth');
  const { pending } = action;
  const style = outline ? Apple.AppleAuthenticationButtonStyle.BLACK : dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK;
  const button = <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.CONTINUE} buttonStyle={style} cornerRadius={28} style={{ height: 52 }}
    onPress={() => { void action.run(async () => {
      onPendingChange?.(true);
      try {
        const id = await signIn();
        await onSignedIn?.(id);
        await model.signedInNow(id);
      } finally { onPendingChange?.(false); }
    }); }} />;
  // The native button can't show progress, so a spinner covers it while the account loads and syncs.
  return <View style={{ gap: 6 }}><View pointerEvents={pending ? 'none' : 'auto'} aria-busy={pending}
    style={outline ? { borderRadius: 28, borderCurve: 'continuous', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' } : undefined}>
    <View style={{ opacity: pending ? 0.4 : 1 }}>{button}</View>
    {pending && <ActivityIndicator style={StyleSheet.absoluteFill} color={outline || !dark ? '#fff' : '#000'} />}
  </View><ActionError error={action.error} /></View>;
}
