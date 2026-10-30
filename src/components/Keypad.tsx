import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { EASE_OUT, Glass, Icon, T, fonts, useTheme } from '../ui';
import { alpha } from '../tint';

export const ERASE = '\u232b';
export const THOUSAND = '000';

// One glass slab, flat keys: the tint blooms under a finger instantly and fades slowly, like the iOS calculator.
export function Keypad({ decimal, tint, onKey, onClear }: { decimal: string | null; tint: string; onKey: (key: string) => void; onClear: () => void }) {
  const rows = [[...'123'], [...'456'], [...'789'], [decimal ?? THOUSAND, '0', ERASE]];
  return <Glass style={{ borderRadius: 30, padding: 6, gap: 2, flexShrink: 1 }}>
    {rows.map(row => <View key={row.join('')} style={{ flexDirection: 'row', gap: 2, flexBasis: 56, flexGrow: 1, flexShrink: 1, minHeight: 44 }}>
      {row.map(key => <Key key={key} label={key} tint={tint} onPress={() => onKey(key)} onLongPress={key === ERASE ? onClear : undefined} />)}
    </View>)}
  </Glass>;
}

function Key({ label, tint, onPress, onLongPress }: { label: string; tint: string; onPress: () => void; onLongPress?: () => void }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [down, setDown] = useState(false);
  const digit = /^\d$/.test(label);
  return <Pressable accessibilityRole="button" accessibilityLabel={label === ERASE ? 'Delete last digit' : label}
    accessibilityHint={label === ERASE ? 'Hold to clear the amount' : undefined}
    onPressIn={() => setDown(true)} onPressOut={() => setDown(false)} onPress={onPress} onLongPress={onLongPress} delayLongPress={400}
    style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 24, borderCurve: 'continuous', backgroundColor: alpha(tint, 0.16), opacity: down ? 1 : 0,
      transitionProperty: 'opacity', transitionDuration: down ? 0 : 280, transitionTimingFunction: EASE_OUT }]} />
    <Animated.View style={{ transform: [{ scale: down && !reduced ? 0.88 : 1 }], transitionProperty: 'transform', transitionDuration: 140, transitionTimingFunction: EASE_OUT }}>
      {label === ERASE ? <Icon name="delete.left" size={22} color={down ? tint : c.muted} fallback={ERASE} />
        : <T maxFontSizeMultiplier={1.4} style={{ fontFamily: digit ? fonts.regular : fonts.medium, fontSize: digit ? 30 : 22, lineHeight: 38, letterSpacing: -0.5,
          fontVariant: ['tabular-nums'], color: digit ? c.ink : c.muted }}>{label}</T>}
    </Animated.View>
  </Pressable>;
}
