import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions, type ViewProps } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { clampDate, dateFromISO, formatDay, localDate } from '../domain';
import { Label, T, haptic, useTheme } from '../ui';

const liquid = isLiquidGlassAvailable();

export interface FloatingDatePickerProps {
  visible: boolean;
  title: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  minimumDate?: string;
  maximumDate?: string;
}

// Liquid Glass on iOS 26+, Apple's thick frosted material before that.
function Frosted({ style, children, ...props }: ViewProps) {
  const { c, dark } = useTheme();
  if (liquid) return <GlassView {...props} style={style}>{children}</GlassView>;
  return <BlurView {...props} intensity={100} tint={dark ? 'systemThickMaterialDark' : 'systemThickMaterialLight'}
    style={[style, { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>{children}</BlurView>;
}

// A floating frosted calendar over a blurred, dimmed screen. Wraps the native inline UIDatePicker.
export function FloatingDatePicker({ visible, title, value, onChange, onClose, minimumDate, maximumDate }: FloatingDatePickerProps) {
  const { c, s, dark } = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width - 28, 400);
  const pick = (date: Date) => {
    const next = clampDate(localDate(date), minimumDate, maximumDate);
    if (next !== value) { haptic('select'); onChange(next); }
  };
  const close = () => { haptic('select'); onClose(); };
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
    <View style={StyleSheet.absoluteFill}>
      {Platform.OS === 'ios' && <BlurView intensity={24} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}
      <Pressable accessibilityRole="button" accessibilityLabel="Close calendar" onPress={close}
        style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.42)' : 'rgba(10,10,12,0.22)' }]} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14, pointerEvents: 'box-none' }}>
        {visible && <Animated.View entering={ZoomIn.springify().damping(17).stiffness(220).withInitialValues({ transform: [{ scale: 0.92 }] })}
          accessibilityViewIsModal style={[styles.shadow, { width: cardWidth }]}>
          <Frosted style={styles.card}>
            <Animated.View entering={FadeIn.duration(220).delay(60)} style={{ gap: 4 }}>
              <View style={[s.row, { alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Label>{title}</Label>
                  <T accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit
                    style={[s.title, { fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] }]}>{formatDay(value)}</T>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Done" hitSlop={10} onPress={close}
                  style={({ pressed }) => [styles.done, { backgroundColor: c.ink, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
                  <T style={{ color: c.inverse, fontWeight: '700', fontSize: 15 }}>Done</T>
                </Pressable>
              </View>
              <View style={[styles.rule, { backgroundColor: c.line }]} />
              {/* Explicit size: the library's own measurement of the inline style can be zero, which hides the calendar. */}
              <DateTimePicker style={{ alignSelf: 'stretch', height: 372 }} value={dateFromISO(value)} mode="date" display="inline"
                minimumDate={minimumDate ? dateFromISO(minimumDate) : undefined} maximumDate={maximumDate ? dateFromISO(maximumDate) : undefined}
                accentColor={c.accent} themeVariant={dark ? 'dark' : 'light'} onValueChange={(_event, date) => pick(date)} />
            </Animated.View>
          </Frosted>
        </Animated.View>}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  shadow: { borderRadius: 34, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 36, shadowOffset: { width: 0, height: 22 } },
  card: { borderRadius: 34, borderCurve: 'continuous', overflow: 'hidden', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  done: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rule: { height: StyleSheet.hairlineWidth, marginTop: 10, marginHorizontal: -16 },
});
