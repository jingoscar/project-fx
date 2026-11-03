import React from 'react';
import { Image, StyleSheet, View, useColorScheme } from 'react-native';
import type { SFSymbol } from 'expo-symbols';
import { Icon, T, useTheme } from '../ui';

// iOS 26 steps are real Shortcuts screenshots from the simulator. iOS 27 steps are redrawn from Apple's Shortcuts User Guide
// (no iOS 27 simulator here): the tile library, "describe a shortcut" screen and editor.
// An orange ring marks what to tap. Decorative: each step's text carries the same information, so screen readers skip them.
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
const TAP = '#FF9500';

function useIOS() {
  const dark = useColorScheme() === 'dark';
  return { bg: dark ? '#000000' : '#FFFFFF', bg27: dark ? '#000000' : '#F4F4F7', group: dark ? '#000000' : '#F2F2F7', cell: dark ? '#1C1C1E' : '#FFFFFF',
    sep: dark ? '#38383A' : '#E5E5EA', label: dark ? '#FFFFFF' : '#000000', second: dark ? '#98989F' : '#8A8A8E', blue: dark ? '#0A84FF' : '#007AFF',
    token: dark ? 'rgba(10,132,255,0.22)' : 'rgba(0,122,255,0.10)', glass: dark ? '#2C2C2E' : '#FFFFFF', edge: dark ? '#2C2C2E' : '#D1D1D6',
    shadow: dark ? 'none' : '0 1px 6px rgba(0,0,0,0.12)', fill: dark ? '#2C2C2E' : '#EEEEF0' };
}

const Txt = ({ children, color, bold, size = 14, center = false }: { children: React.ReactNode; color?: string; bold?: boolean; size?: number; center?: boolean }) => {
  const ios = useIOS();
  return <T numberOfLines={center ? undefined : 1} style={{ fontSize: size, lineHeight: size + 4, color: color ?? ios.label, fontWeight: bold ? '600' : '400', textAlign: center ? 'center' : 'left' }}>{children}</T>;
};

function Screen({ children, tone = 'plain' }: { children: React.ReactNode; tone?: 'plain' | 'soft' | 'group' }) {
  const ios = useIOS();
  return <View {...hidden} style={{ borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: ios.edge,
    backgroundColor: tone === 'group' ? ios.group : tone === 'soft' ? ios.bg27 : ios.bg }}>{children}</View>;
}

// The ring is an overlay, so marking a target never shifts the layout around it.
function Tap({ on = true, radius = 10, children }: { on?: boolean; radius?: number; children: React.ReactNode }) {
  return <View>{children}{on && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 2.5, borderColor: TAP, borderRadius: radius }]} />}</View>;
}

const Spacer = () => <View style={{ flex: 1 }} />;
const Chevron = () => { const ios = useIOS(); return <Icon name="chevron.right" size={11} color={ios.second} fallback={'\u203a'} />; };

// Round and pill-shaped glass buttons, as in the iOS 26 and 27 headers.
function GlassCircle({ icon, fallback, hot = false, size = 34 }: { icon: SFSymbol; fallback: string; hot?: boolean; size?: number }) {
  const ios = useIOS();
  return <Tap on={hot} radius={size / 2}><View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ios.glass, boxShadow: ios.shadow, alignItems: 'center', justifyContent: 'center' }}>
    <Icon name={icon} size={size * 0.42} color={ios.label} fallback={fallback} />
  </View></Tap>;
}
function GlassPill({ children, hot = false }: { children: string; hot?: boolean }) {
  const ios = useIOS();
  return <Tap on={hot} radius={17}><View style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: ios.glass, boxShadow: ios.shadow, alignItems: 'center', justifyContent: 'center' }}>
    <Txt>{children}</Txt></View></Tap>;
}
const Header = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 12 }}>{children}</View>;

// Light-blue tokens for variables and parameters inside action sentences.
function Token({ children, dim = false, hot = false }: { children: string; dim?: boolean; hot?: boolean }) {
  const ios = useIOS();
  return <Tap on={hot} radius={8}><View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: ios.token, opacity: dim ? 0.7 : 1 }}>
    <Txt color={ios.blue} size={14}>{children}</Txt></View></Tap>;
}

const pouchy = <View style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: '#0A0A0C', alignItems: 'center', justifyContent: 'center' }}>
  <Icon name="creditcard.fill" size={13} color="#fff" fallback={'\u25AD'} /></View>;

// The "Log Expense" action reads as a sentence, from the intent's parameter summary.
function ActionCard({ amount, merchant, hot }: { amount: string; merchant: string; hot?: 'amount' }) {
  const ios = useIOS();
  return <View style={{ marginHorizontal: 12, padding: 10, borderRadius: 18, borderCurve: 'continuous', backgroundColor: ios.cell, boxShadow: ios.shadow }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      {pouchy}<Txt>Log</Txt><Token hot={hot === 'amount'} dim={amount === 'Amount'}>{amount}</Token>
      <Txt>at</Txt><Token dim={merchant === 'Merchant'}>{merchant}</Token><Txt>in Pouchy</Txt>
    </View>
  </View>;
}

// Bottom panel of the editor: search field above the undo, redo, info, share and run buttons.
function ActionPanel({ search, value, infoHot = false }: { search: string; value?: string; infoHot?: boolean }) {
  const ios = useIOS();
  const tools: { icon: SFSymbol; fallback: string }[] = [
    { icon: 'arrow.uturn.backward', fallback: '\u21B6' }, { icon: 'arrow.uturn.forward', fallback: '\u21B7' }, { icon: 'info.circle', fallback: 'i' },
    { icon: 'square.and.arrow.up', fallback: '\u2191' }, { icon: 'play.fill', fallback: '\u25B6' },
  ];
  return <View style={{ margin: 12, padding: 10, gap: 8, borderRadius: 24, borderCurve: 'continuous', backgroundColor: ios.glass, boxShadow: ios.shadow }}>
    <View style={{ alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: ios.sep }} />
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 10, borderRadius: 17, backgroundColor: ios.fill }}>
      <Icon name="magnifyingglass" size={13} color={ios.second} fallback={'\u2315'} /><Txt color={value ? ios.label : ios.second}>{value ?? search}</Txt>
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
      {tools.map((t, i) => <Tap key={t.icon} on={infoHot && i === 2} radius={16}><View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={t.icon} size={16} color={i < 2 ? ios.second : ios.label} fallback={t.fallback} /></View></Tap>)}
    </View>
  </View>;
}

const SearchResult = () => {
  const ios = useIOS();
  return <View style={{ marginHorizontal: 12, marginTop: 12, borderRadius: 14, borderCurve: 'continuous', backgroundColor: ios.cell, boxShadow: ios.shadow }}>
    <Tap radius={14}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 12 }}>
      {pouchy}<View style={{ flex: 1 }}><Txt bold>Log Expense</Txt><Txt size={11} color={ios.second}>Pouchy</Txt></View>
    </View></Tap>
  </View>;
};

// Settings-style rows for the sheets and the summary screen.
function Group({ header, footer, children }: { header?: string; footer?: string; children: React.ReactNode }) {
  const ios = useIOS();
  return <View style={{ marginHorizontal: 12, marginBottom: 10 }}>
    {!!header && <View style={{ paddingHorizontal: 12, paddingBottom: 5 }}><Txt color={ios.second} size={11}>{header.toUpperCase()}</Txt></View>}
    <View style={{ borderRadius: 11, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: ios.cell }}>{children}</View>
    {!!footer && <View style={{ paddingHorizontal: 12, paddingTop: 5 }}><T style={{ fontSize: 11, lineHeight: 14, color: ios.second }}>{footer}</T></View>}
  </View>;
}
function Cell({ children, last = false, hot = false }: { children: React.ReactNode; last?: boolean; hot?: boolean }) {
  const ios = useIOS();
  return <Tap on={hot} radius={11}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42, paddingHorizontal: 12,
    borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: ios.sep }}>{children}</View></Tap>;
}
function Toggle({ on = false }: { on?: boolean }) {
  const ios = useIOS();
  return <View style={{ width: 38, height: 23, borderRadius: 12, padding: 2, backgroundColor: on ? '#34C759' : ios.sep, alignItems: on ? 'flex-end' : 'flex-start' }}>
    <View style={{ width: 19, height: 19, borderRadius: 10, backgroundColor: '#fff' }} />
  </View>;
}

// ---- iOS 26: real screenshots from the iOS 26.5 simulator ----

// Targets are [x, y, width, height] fractions of the image, measured from the simulator's accessibility frames,
// so the outline stays on target at any width.
type Box = [number, number, number, number];
function Shot({ src, aspect, tap }: { src: number; aspect: number; tap: Box[] }) {
  const ios = useIOS();
  return <View {...hidden} style={{ aspectRatio: aspect, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: ios.edge }}>
    <Image source={src} resizeMode="stretch" style={{ width: '100%', height: '100%' }} />
    {tap.map(([x, y, w, h]) => <View key={`${x}${y}`} pointerEvents="none" style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`,
      width: `${w * 100}%`, height: `${h * 100}%`, borderRadius: 999, borderWidth: 2.5, borderColor: TAP }} />)}
  </View>;
}
const ios26 = [
  () => <Shot src={require('../../assets/autolog/ios26-1.png')} aspect={1206 / 440} tap={[[0.27, 0.54, 0.46, 0.4]]} />,
  () => <Shot src={require('../../assets/autolog/ios26-2.png')} aspect={1206 / 430} tap={[[0.04, 0.5, 0.92, 0.44]]} />,
  () => <Shot src={require('../../assets/autolog/ios26-3.png')} aspect={1206 / 870} tap={[[0.04, 0.61, 0.92, 0.2], [0.78, 0.055, 0.19, 0.165]]} />,
  () => <Shot src={require('../../assets/autolog/ios26-4.png')} aspect={1206 / 580} tap={[[0.04, 0.67, 0.92, 0.3]]} />,
  () => <Shot src={require('../../assets/autolog/ios26-5.png')} aspect={1206 / 540} tap={[[0.25, 0.49, 0.23, 0.2]]} />,
];

// The trigger list row, as on iOS 26.5: Wallet, "When I tap a Wallet Card or Pass".
const TriggerSheet = () => {
  const ios = useIOS();
  return <Screen tone="group">
    <View style={{ height: 10 }} />
    <Group>
      <Cell hot last><Icon name="wallet.pass.fill" size={22} color="#E9B949" fallback={'\u25AD'} />
        <View style={{ flex: 1 }}><Txt>Wallet</Txt><Txt size={12} color={ios.second}>{'\u201CWhen I tap a Wallet Card or Pass\u201D'}</Txt></View><Chevron /></Cell>
    </Group>
  </Screen>;
};

// Tapping Amount opens the variables bar; picking Shortcut Input then lists its details.
const FillSentence = () => {
  const ios = useIOS();
  const props = ['Amount', 'Merchant', 'Card or Pass'];
  return <Screen tone="soft">
    <View style={{ paddingTop: 12 }}><ActionCard amount="Shortcut Input" merchant="Merchant" hot="amount" /></View>
    <View style={{ margin: 12, padding: 10, borderRadius: 18, borderCurve: 'continuous', backgroundColor: ios.glass, boxShadow: ios.shadow }}>
      <Txt bold>Shortcut Input</Txt>
      {props.map((p, i) => <Tap key={p} on={i === 0} radius={8}><View style={{ flexDirection: 'row', alignItems: 'center', height: 30, paddingHorizontal: 4 }}>
        <Txt>{p}</Txt><Spacer />{i === 0 && <Icon name="checkmark" size={12} color={ios.blue} fallback={'\u2713'} />}</View></Tap>)}
    </View>
  </Screen>;
};

// ---- iOS 27 ----

// The library is a grid of colour tiles with a floating + at the bottom and no tab bar.
const Library27 = () => {
  const tiles: { name: string; color: string; icon: SFSymbol; fallback: string }[] = [
    { name: 'Music Cheer', color: '#F2556B', icon: 'face.smiling', fallback: '\u263A' }, { name: 'Running Late', color: '#12B5F0', icon: 'bell.fill', fallback: '\u25CF' },
    { name: 'Zip and Email', color: '#3F5CC4', icon: 'envelope.fill', fallback: '\u2709' }, { name: 'Message Gif', color: '#8E4FC8', icon: 'bubble.left.and.bubble.right.fill', fallback: '\u25AD' },
  ];
  return <Screen tone="soft">
    <Header><GlassCircle icon="chevron.left" fallback={'\u2039'} /><GlassPill>Select</GlassPill></Header>
    <View style={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10 }}><Txt size={24} bold>All Shortcuts</Txt></View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12 }}>
      {tiles.map(t => <View key={t.name} style={{ width: '48%', flexGrow: 1, height: 64, padding: 8, borderRadius: 14, borderCurve: 'continuous', backgroundColor: t.color, justifyContent: 'space-between' }}>
        <Icon name={t.icon} size={14} color="#fff" fallback={t.fallback} /><Txt size={12} bold color="#fff">{t.name}</Txt></View>)}
    </View>
    <View style={{ alignItems: 'center', paddingVertical: 12 }}><GlassCircle icon="plus" fallback="+" size={44} hot /></View>
  </Screen>;
};

// A new shortcut opens "describe it" first; Edit switches to building it by hand.
const NewShortcut27 = () => {
  const ios = useIOS();
  return <Screen tone="soft">
    <Header><GlassCircle icon="chevron.left" fallback={'\u2039'} /><Txt bold>New Shortcut</Txt><GlassPill hot>Edit</GlassPill></Header>
    <View style={{ margin: 14, paddingVertical: 24, paddingHorizontal: 20, gap: 8, borderRadius: 30, borderCurve: 'continuous', backgroundColor: ios.glass, boxShadow: ios.shadow, alignItems: 'center' }}>
      <Txt size={17} bold center>What do you want your shortcut to do?</Txt>
      <Txt size={12} color={ios.second} center>{'\u201C'}Remind me to read this article later{'\u201D'}</Txt>
    </View>
  </Screen>;
};

const SearchAction27 = () => <Screen tone="soft"><SearchResult /><ActionPanel search="Search" value="Log Expense" /></Screen>;

// The info button sits in the editor's bottom panel; it opens the shortcut's settings, including Privacy.
const Privacy27 = () => <Screen tone="soft">
  <ActionPanel search="Search" infoHot />
  <Group footer="The automation will not notify you when it is triggered.">
    <Cell hot last><Txt>Allow Running When Locked</Txt><Spacer /><Toggle on /></Cell>
  </Group>
</Screen>;

export const stepDiagrams = {
  ios26,
  ios27: [Library27, NewShortcut27, TriggerSheet, SearchAction27, FillSentence, Privacy27],
};

const flow: { icon: SFSymbol; fallback: string; title: string; note: string }[] = [
  { icon: 'wave.3.right.circle.fill', fallback: '\u25CE', title: 'Tap to pay', note: 'Apple Pay' },
  { icon: 'bolt.fill', fallback: '\u26A1', title: 'Shortcuts runs', note: 'Sends amount and merchant' },
  { icon: 'bell.fill', fallback: '\u25CF', title: 'You get a ping', note: 'Logged in Pouchy' },
  { icon: 'tray.and.arrow.down.fill', fallback: '\u2193', title: 'Open Pouchy', note: 'It lands with an Auto tag' },
];

// How a purchase travels from the card to the ledger.
export function AutoLogFlow() {
  const { c, s } = useTheme();
  return <View accessible accessibilityLabel={flow.map((f, i) => `${i + 1}. ${f.title}: ${f.note}`).join('. ')} style={{ gap: 0 }}>
    {flow.map((f, i) => <View key={f.title}>
      <View style={[s.row, { justifyContent: 'flex-start', gap: 12 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={f.icon} size={18} fallback={f.fallback} />
        </View>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>{f.title}</T>
          <T style={s.muted}>{f.note}</T>
        </View>
      </View>
      {i < flow.length - 1 && <View style={{ width: 2, height: 14, marginLeft: 17, backgroundColor: c.line }} />}
    </View>)}
  </View>;
}
