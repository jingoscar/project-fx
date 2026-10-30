import React, { useContext, useLayoutEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { HeaderShownContext } from '@react-navigation/elements';
import type { SFSymbol } from 'expo-symbols';
import { Glass, Icon, T, Title, haptic, useTheme } from '../ui';

export interface HeaderAction { label: string; icon: SFSymbol; onPress: () => void }

// Declares a screen's title and actions once. Where a navigator draws a header (the native iOS translucent bar)
// they go there as native bar items; where none is shown (web tabs) they render at the top of the page instead.
export function ScreenHeader({ title, actions = [] }: { title: string; actions?: HeaderAction[] }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const headerShown = useContext(HeaderShownContext);
  const { c, s } = useTheme();
  const latest = useRef(actions);
  latest.current = actions;
  const signature = actions.map(a => `${a.label}:${a.icon}`).join('|');
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: title,
      unstable_headerRightItems: signature ? () => latest.current.map((action, index) => ({
        type: 'button' as const, label: action.label, accessibilityLabel: action.label,
        icon: { type: 'sfSymbol' as const, name: action.icon },
        onPress: () => { haptic('select'); latest.current[index]?.onPress(); },
      })) : undefined,
    });
  }, [navigation, title, signature]);
  if (headerShown) return null;
  return <View style={[s.row, { alignItems: 'center' }]}>
    <View style={{ flex: 1 }}><Title>{title}</Title></View>
    {actions.map(action => <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} hitSlop={8}
      onPress={() => { haptic('select'); action.onPress(); }}>
      <Glass interactive style={s.pill}><Icon name={action.icon} size={14} color={c.ink} /><T style={s.chipText}>{action.label}</T></Glass>
    </Pressable>)}
  </View>;
}
