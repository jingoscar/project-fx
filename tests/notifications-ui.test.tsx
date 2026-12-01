import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationEntry } from '../src/notifications';

const mocks = vi.hoisted(() => ({
  model: { namespace: 'guest', guestWarning: false, notifications: { entries: [] as NotificationEntry[], ready: true, error: null } },
  navigate: vi.fn(), options: vi.fn(), read: vi.fn(), clear: vi.fn(),
}));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable' }));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: mocks.options }) }));
vi.mock('@react-navigation/elements', async () => ({ HeaderShownContext: (await import('react')).createContext(false) }));
vi.mock('../modules/travel-native', () => ({ travelNative: null }));
vi.mock('../src/model', () => ({ useModelContext: () => mocks.model }));
vi.mock('../src/navigation', () => ({ navigation: { navigate: mocks.navigate } }));
vi.mock('../src/notifications', () => ({
  diagnosticsEnabled: true, clearNotifications: mocks.clear, markNotificationsRead: mocks.read, loadNotifications: async () => true,
}));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Badge: 'Badge', Button: 'Button', Card: 'Card', Label: 'Label', Page: 'Page',
  PendingStatus: 'PendingStatus', Press: 'Press', T: 'Text', Title: 'Title', Glass: 'Glass', Icon: 'Icon', haptic() {},
  useTheme: () => ({ c: { accent: 'blue' }, s: { row: {}, small: {}, muted: {}, heading: {} } }),
}));
import { ScreenHeader } from '../src/components/ScreenHeader';
import { NotificationsScreen } from '../src/screens/Notifications';
import { Button, Press } from '../src/ui';

let tree: ReactTestRenderer;
const entry = (id: string, scope: string): NotificationEntry => ({
  id, scope, category: 'expense', title: `Failed ${id}`, message: 'Please retry.', createdAt: 1000, updatedAt: 1000, read: false, count: 1, severity: 'error',
});
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.model.guestWarning = false; mocks.model.notifications.entries = [];
  mocks.read.mockResolvedValue(true); mocks.clear.mockResolvedValue(true);
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.unstubAllGlobals(); });
describe('notification entry points and history', () => {
  it('adds a native unread badge for only the current account and device events', async () => {
    mocks.model.notifications.entries = [entry('guest', 'guest'), entry('device', 'device'), entry('private', 'alice')];
    await act(() => { tree = create(<ScreenHeader title="Convert." notifications />); });
    const options = mocks.options.mock.lastCall![0];
    const bell = options.unstable_headerRightItems().at(-1);
    expect(bell.badge.value).toBe(2);
    expect(bell.accessibilityLabel).toBe('Notifications, 2 unread');
    bell.onPress();
    expect(mocks.navigate).toHaveBeenCalledWith('Notifications');
  });
  it('shows the persistent signed-out warning with a sign-in route', async () => {
    mocks.model.guestWarning = true;
    await act(() => { tree = create(<ScreenHeader title="Trip." notifications />); });
    expect(JSON.stringify(tree.toJSON())).toContain('Your account signed in on another iPhone, so it was removed from this one');
    await act(() => tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel === 'Sign in again')!.props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('Main', { screen: 'Settings' });
  });
  it('does not expose another account and marks an expanded entry as read', async () => {
    mocks.model.notifications.entries = [entry('mine', 'guest'), entry('private', 'alice')];
    await act(() => { tree = create(<NotificationsScreen />); });
    expect(JSON.stringify(tree.toJSON())).not.toContain('Failed private');
    const row = tree.root.findAllByType(Press).find(node => node.props.accessibilityLabel?.startsWith('Unread. Failed mine'));
    await act(() => row!.props.onPress());
    expect(mocks.read).toHaveBeenCalledWith('guest', 'mine');
    expect(JSON.stringify(tree.toJSON())).toContain('First recorded');
  });
  it('requires confirmation before clearing history', async () => {
    mocks.model.notifications.entries = [entry('mine', 'guest')];
    await act(() => { tree = create(<NotificationsScreen />); });
    const header = tree.root.findByType(ScreenHeader);
    await act(() => header.props.actions[0].menu[1].onPress());
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('Your trips, expenses and notification settings will not change.');
    await act(() => tree.root.findAllByType(Button).find(node => node.props.title === 'Clear notification history')!.props.onPress());
    expect(mocks.clear).toHaveBeenCalledWith('guest');
  });
});
