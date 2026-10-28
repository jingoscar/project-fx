import React from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextProps, type TextInputProps, type ViewProps } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

export const colors = { ink: '#111114', muted: '#64646c', blue: '#0055e8', card: '#f5f5f7', line: '#e5e5ea', white: '#ffffff' };
export function T({ style, ...props }: TextProps) { return <Text {...props} style={[s.text, style]} />; }
export function Title({ children }: { children: React.ReactNode }) { return <T accessibilityRole="header" style={s.title}>{children}</T>; }
export function Label({ children, light = false }: { children: React.ReactNode; light?: boolean }) { return <T style={[s.label, light && { color: '#c8c8d0' }]}>{children}</T>; }
export function Card({ style, ...props }: ViewProps) { return <View {...props} style={[s.card, style]} />; }
export function Button({ title, onPress, secondary = false, disabled = false, loading = false, testID }: {
  title: string; onPress: () => void; secondary?: boolean; disabled?: boolean; loading?: boolean; testID?: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || loading }} testID={testID}
    disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondary, (disabled || loading) && { opacity: .45 }, pressed && { opacity: .75 }]}>
    {loading ? <ActivityIndicator color={secondary ? colors.ink : '#fff'} /> : <T style={[s.buttonText, secondary && { color: colors.ink }]}>{title}</T>}
  </Pressable>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6 }}><T style={s.muted}>{label}</T><TextInput autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="done" onSubmitEditing={Keyboard.dismiss} {...props} accessibilityLabel={label}
    placeholderTextColor="#76767c" style={[s.field, props.style]} /></View>;
}
export function Page({ children, compact = false }: { children: React.ReactNode; compact?: boolean }) {
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
    contentContainerStyle={[s.page, compact && { gap: 7, paddingTop: 8, paddingBottom: 12 }]}>{children}</ScrollView>;
}
export function Chip({ title, selected, onPress }: { title: string; selected: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
    style={[s.chip, selected && { backgroundColor: colors.ink, borderColor: colors.ink }]}>
    <T style={[{ fontSize: 12 }, selected && { color: '#fff' }]}>{title}</T></Pressable>;
}
export function Orbit() {
  return <Svg height={120} width="100%" viewBox="0 0 300 120" accessibilityElementsHidden>
    <Circle cx="150" cy="60" r="53" fill="none" stroke="#c8c8d0" strokeWidth=".8" />
    <Ellipse cx="150" cy="60" rx="26" ry="53" fill="none" stroke="#c8c8d0" strokeWidth=".8" />
    <Ellipse cx="150" cy="60" rx="53" ry="20" fill="none" stroke="#c8c8d0" strokeWidth=".8" />
    <Ellipse cx="150" cy="60" rx="128" ry="29" rotation={-16} origin="150,60" fill="none" stroke="#c8c8d0" strokeWidth=".8" />
    <Circle cx="250" cy="31" r="9" fill={colors.blue} />
  </Svg>;
}
export function TabIcon({ name, color }: { name: string; color: string }) {
  const paths: { [key: string]: string } = {
    Convert: 'M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4',
    Trip: 'M4 7h16v14H4zM9 7V3h6v4M8 11v6m8-6v6',
    Journal: 'M4 3h7c2 0 3 1 3 3v15c0-2-1-3-3-3H4zM14 6c0-2 1-3 3-3h4v15h-4c-2 0-3 1-3 3',
    Settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  };
  return <Svg width={23} height={23} viewBox="0 0 24 24"><Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
export const s = StyleSheet.create({
  text: { fontFamily: 'Poppins', color: colors.ink, fontSize: 14 },
  title: { fontFamily: 'Poppins600', fontSize: 32, letterSpacing: -1.2, lineHeight: 42 },
  subtitle: { fontFamily: 'Poppins600', fontSize: 18 },
  label: { color: colors.muted, fontFamily: 'Poppins500', fontSize: 10, letterSpacing: 1.4, textTransform: 'uppercase' },
  muted: { fontSize: 12, color: colors.muted, lineHeight: 20 },
  small: { fontSize: 11, lineHeight: 18 },
  page: { padding: 22, paddingBottom: 36, gap: 16 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 18, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 50, backgroundColor: colors.blue, borderRadius: 15, alignItems: 'center', justifyContent: 'center', padding: 12 },
  buttonText: { fontFamily: 'Poppins600', color: '#fff', fontSize: 14, textAlign: 'center' },
  secondary: { backgroundColor: colors.card },
  field: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 13, backgroundColor: colors.card, color: colors.ink, fontFamily: 'Poppins', fontSize: 15, minHeight: 48 },
  chip: { borderWidth: 1, borderColor: colors.line, minHeight: 44, borderRadius: 24, paddingHorizontal: 14, justifyContent: 'center' },
  amount: { fontFamily: 'Poppins500', fontSize: 38, letterSpacing: -1.8, fontVariant: ['tabular-nums'] },
  link: { color: colors.blue, paddingVertical: 12, fontSize: 12 },
  entry: { paddingVertical: 16, borderBottomWidth: 1, borderColor: colors.line, gap: 5 },
  dark: { backgroundColor: colors.ink }, white: { color: '#fff' },
});
