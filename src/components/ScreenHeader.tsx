import React, { useContext, useLayoutEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { HeaderShownContext } from '@react-navigation/elements';
import type { SFSymbol } from 'expo-symbols';
import { Card, Glass, Icon, Press, T, Title, haptic, useTheme } from '../ui';
import { useModelContext } from '../model';
import { navigation as rootNavigation } from '../navigation';

export interface HeaderItem { label: string; icon: SFSymbol; onPress: () => void; disabled?: boolean; badge?: number }
// With `menu`, the action opens a native pull-down menu instead of firing onPress.
export interface HeaderAction extends HeaderItem { menu?: HeaderItem[] }

// Declares a screen's title and actions once. Where a navigator draws a header (the native iOS translucent bar)
// they go there as native bar items; where none is shown (web tabs) they render at the top of the page instead.
export function ScreenHeader({ title, actions: supplied = [], notifications = false }: { title: string; actions?: HeaderAction[]; notifications?: boolean }) {
  const model = useModelContext();
  const unread = model.notifications.entries.filter(entry => !entry.read && (entry.scope === 'device' || entry.scope === model.namespace)).length;
  const actions: HeaderAction[] = notifications ? [...supplied, { label: unread ? `Notifications, ${unread} unread` : 'Notifications',
    icon: 'bell', badge: unread || undefined, onPress: () => rootNavigation.navigate('Notifications') }] : supplied;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const headerShown = useContext(HeaderShownContext);
  const { c, s } = useTheme();
  const latest = useRef(actions);
  latest.current = actions;
  const signature = actions.map(a => `${a.label}:${a.icon}:${a.disabled}:${a.badge}:${a.menu?.map(m => `${m.label}:${m.disabled}`).join(',') ?? ''}`).join('|');
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: title,
      unstable_headerRightItems: signature ? () => latest.current.map((action, index) => {
        const shared = { label: action.label, accessibilityLabel: action.label, disabled: action.disabled,
          badge: action.badge ? { value: action.badge } : undefined, icon: { type: 'sfSymbol' as const, name: action.icon } };
        return action.menu ? {
          ...shared, type: 'menu' as const,
          menu: { items: action.menu.map((item, i) => ({
            type: 'action' as const, label: item.label, disabled: item.disabled, icon: { type: 'sfSymbol' as const, name: item.icon },
            onPress: () => { haptic('select'); latest.current[index]?.menu?.[i]?.onPress(); },
          })) },
        } : { ...shared, type: 'button' as const, onPress: () => { haptic('select'); latest.current[index]?.onPress(); } };
      }) : undefined,
    });
  }, [navigation, title, signature]);
  return <>
    {!headerShown && <View style={[s.row, { alignItems: 'center' }]}>
    <View style={{ flex: 1 }}><Title>{title}</Title></View>
    {actions.flatMap(action => action.menu ?? [action]).map(action => <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} disabled={action.disabled} accessibilityState={{ disabled: action.disabled }} hitSlop={8}
      onPress={() => { haptic('select'); action.onPress(); }}>
      <Glass interactive style={s.pill}><Icon name={action.icon} size={14} color={c.ink} /><T style={s.chipText}>{action.label}</T></Glass>
    </Pressable>)}
    </View>}
    {notifications && model.guestWarning && <Card style={{ gap: 6, paddingVertical: 12 }}>
      <View style={s.row}><Icon name="exclamationmark.triangle.fill" size={18} color={c.warning} />
        <T style={{ flex: 1, fontWeight: '600' }}>Signed out</T>
        <Press accessibilityRole="button" accessibilityLabel="Sign in again" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
          onPress={() => rootNavigation.navigate('Main', { screen: 'Settings' })}><T style={s.link}>Sign in</T></Press>
      </View>
      <T style={s.muted}>Your account signed in on another iPhone, so it was removed from this one. Your records are safe in your account. Sign in again to use them here; Apple Pay purchases wait until you do.</T>
    </Card>}
    {notifications && model.notifications.error && <Press accessibilityRole="button" accessibilityLabel="Notification history needs attention"
      onPress={() => rootNavigation.navigate('Notifications')}>
      <T accessibilityRole="alert" style={s.muted}>Notification history needs attention. Tap to retry.</T>
    </Press>}
  </>;
}
