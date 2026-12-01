import React, { useState } from 'react';
import { View } from 'react-native';
import type { SFSymbol } from 'expo-symbols';
import { useModelContext } from '../model';
import { clearNotifications, diagnosticsEnabled, loadNotifications, markNotificationsRead, type NotificationEntry } from '../notifications';
import { ActionError, Badge, Button, Card, Label, Page, PendingStatus, Press, T, useTheme } from '../ui';
import { ScreenHeader } from '../components/ScreenHeader';

const icons: Record<NotificationEntry['category'], SFSymbol> = {
  account: 'person.crop.circle', sync: 'arrow.triangle.2.circlepath', wallet: 'wave.3.right', expense: 'receipt',
  rates: 'bell', purchase: 'sparkles', diagnostic: 'ladybug',
};
export function NotificationsScreen() {
  const model = useModelContext();
  const { c, s } = useTheme();
  const { entries, ready, error } = model.notifications;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const visible = entries.filter(entry => entry.scope === 'device' || entry.scope === model.namespace);
  const unread = visible.filter(entry => !entry.read).length;
  let day = '';
  return <Page>
    <ScreenHeader title="Notifications." actions={[{
      label: 'Notification actions', icon: 'ellipsis', onPress: () => {}, menu: [
        { label: 'Mark all as read', icon: 'checkmark', disabled: !unread, onPress: () => void markNotificationsRead(model.namespace) },
        { label: 'Clear history', icon: 'trash', disabled: !visible.length, onPress: () => setConfirmClear(true) },
      ],
    }]} />
    <T style={s.muted}>Errors only. The last 7 days, up to 100 errors. Stored only on this device.</T>
    {model.guestWarning && <Card>
      <T style={{ fontWeight: '600' }}>Signed out</T>
      <T style={s.muted}>Your account signed in on another iPhone, so it was removed from this one. Your records are safe in your account. Sign in again in Settings to use them here.</T>
    </Card>}
    {diagnosticsEnabled && <T style={s.muted}>Testing diagnostics are on. They contain reference codes, not credentials or transaction details.</T>}
    {!ready && !error && <PendingStatus label="Loading notifications..." />}
    <ActionError error={error} />
    {error && <Button secondary title="Retry notification history" onPress={loadNotifications} />}
    {confirmClear && <Card>
      <T>Clear this notification history? Your trips, expenses and notification settings will not change.</T>
      <Button destructive title="Clear notification history" onPress={async () => {
        if (await clearNotifications(model.namespace)) { setConfirmClear(false); setExpanded(null); }
      }} />
      <Button secondary title="Keep history" onPress={() => setConfirmClear(false)} />
    </Card>}
    {ready && !error && !visible.length && <Card>
      <Badge icon="bell" />
      <T style={s.heading}>You are all caught up.</T>
      <T style={s.muted}>Error messages will appear here. Routine account sessions, saved purchases and rate alerts are not recorded.</T>
    </Card>}
    {visible.map(entry => {
      const date = new Date(entry.updatedAt);
      const label = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      const heading = label !== day;
      day = label;
      const open = expanded === entry.id;
      return <React.Fragment key={entry.id}>
        {heading && <Label>{label}</Label>}
        <Press scale={0.99} accessibilityRole="button" accessibilityState={{ expanded: open }}
          accessibilityLabel={`${entry.read ? '' : 'Unread. '}${entry.title}. ${date.toLocaleString()}`}
          onPress={() => { setExpanded(open ? null : entry.id); if (!entry.read) void markNotificationsRead(model.namespace, entry.id); }}>
          <Card style={{ gap: 10 }}>
            <View style={[s.row, { alignItems: 'flex-start', justifyContent: 'flex-start' }]}>
              <Badge icon={icons[entry.category]} color={entry.severity === 'error' ? c.danger : entry.severity === 'warning' ? c.warning : undefined} />
              <View style={{ flex: 1, gap: 4 }}>
                <T style={{ fontWeight: entry.read ? '500' : '700' }}>{entry.title}</T>
                <T style={s.muted} numberOfLines={open ? undefined : 2}>{entry.message}</T>
                <T style={[s.small, { color: c.muted }]}>{date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{entry.count > 1 ? ` / ${entry.count} occurrences` : ''}</T>
              </View>
              {!entry.read && <View accessibilityElementsHidden style={{ width: 7, height: 7, borderRadius: 4, marginTop: 6, backgroundColor: c.accent }} />}
            </View>
            {open && <View style={{ gap: 4 }}>
              <T style={s.small}>{entry.category === 'diagnostic' ? 'Testing diagnostic' : entry.category.charAt(0).toUpperCase() + entry.category.slice(1)}</T>
              <T style={s.muted}>First recorded {new Date(entry.createdAt).toLocaleString()}</T>
              {entry.context && <T style={s.muted}>Context: {entry.context}</T>}
              {entry.reference && <T selectable style={s.small}>Reference: {entry.reference}</T>}
              {entry.scope !== 'device' && <T style={s.muted}>Saved under {entry.scope === 'guest' ? 'this iPhone while signed out' : 'your signed-in account'}.</T>}
            </View>}
          </Card>
        </Press>
      </React.Fragment>;
    })}
  </Page>;
}
