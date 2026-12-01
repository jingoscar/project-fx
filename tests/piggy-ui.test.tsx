import React from 'react';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { depositSchema, expenseSchema, piggySchema, prefsSchema, type Expense, type Piggy, type RecordData } from '../src/domain';

const mocks = vi.hoisted(() => ({
  model: {} as Record<string, unknown>, save: vi.fn(), navigate: vi.fn(), back: vi.fn(), pop: vi.fn(), notify: vi.fn(),
  keep: vi.fn(), drop: vi.fn(), pick: vi.fn(),
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' } }));
vi.mock('@react-native-community/datetimepicker', () => ({ default: 'DateTimePicker' }));
vi.mock('react-native-reanimated', () => {
  const chain: Record<string, unknown> = {};
  for (const key of ['duration', 'easing', 'delay']) chain[key] = () => chain;
  return { default: { View: 'AnimatedView' }, FadeIn: chain, useReducedMotion: () => true };
});
vi.mock('expo-crypto', () => ({ randomUUID }));
vi.mock('../modules/travel-native', () => ({ travelNative: { requestNotifications: mocks.notify } }));
vi.mock('../src/model', () => ({ useModelContext: () => mocks.model }));
vi.mock('../src/navigation', () => ({ navigation: { navigate: mocks.navigate } }));
vi.mock('../src/services/backgrounds', () => ({ keepBackground: mocks.keep, dropBackground: mocks.drop, pickBackground: mocks.pick }));
vi.mock('../src/components/Scenes', () => ({ BackgroundPicker: 'BackgroundPicker', sceneTint: () => undefined, backdrop: () => ({}) }));
vi.mock('../src/components/DateField', () => ({ DateField: 'DateField', DateRangeField: 'DateRangeField' }));
vi.mock('../src/components/ScreenHeader', () => ({ ScreenHeader: 'ScreenHeader' }));
vi.mock('../src/ui', () => ({
  ActionError: 'ActionError', Button: 'Button', Card: 'Card', Chip: 'Chip', Field: 'Field', Hero: 'Hero', Icon: 'Icon', Label: 'Label',
  Meter: 'Meter', Page: 'Page', Press: 'Press', Segmented: 'Segmented', T: 'Text', Toggle: 'Toggle', haptic() {},
  useTheme: () => ({ c: { danger: 'red', warning: 'orange', muted: 'grey', fill: 'grey' }, s: new Proxy({}, { get: () => ({}) }) }),
}));
import DateTimePicker from '@react-native-community/datetimepicker';
import { PiggyEditScreen, PiggyScreen, PiggySection } from '../src/screens/Piggy';
import { Button, Field, Press, Segmented, Toggle } from '../src/ui';

let tree: ReactTestRenderer;
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const piggy = (patch: Partial<Piggy> = {}): Piggy => piggySchema.parse({ kind: 'piggy', id: id(), revision: 1, deleted: false, name: 'Bike',
  currency: 'SGD', target: '50000', start: '2026-11-01', end: '2026-12-31', counts: false, reminder: null, ...patch });
const text = () => JSON.stringify(tree.toJSON());
const button = (title: string) => tree.root.findAllByType(Button).find(node => node.props.title === title)!;
const field = (label: string) => tree.root.findAllByType(Field).find(node => node.props.label.startsWith(label))!;
const saved = () => mocks.save.mock.calls.map(call => call[0] as RecordData);
const nav = { goBack: mocks.back, pop: mocks.pop } as never;
const open = (records: RecordData[]) => { mocks.model = { ...mocks.model, records }; };
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 10, 12));
  mocks.model = { everyday: 'open', records: [], preferences: prefsSchema.parse({ home: 'SGD' }), save: mocks.save, syncNow: async () => {} };
  mocks.save.mockImplementation(async (record: RecordData) => record);
  mocks.notify.mockResolvedValue(true);
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('piggybanks in Everyday', () => {
  it('invites a first piggybank, then lists each with progress', async () => {
    await act(() => { tree = create(<PiggySection />); });
    await act(() => button('Start a piggybank').props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('PiggyEdit', {});
    const bike = piggy();
    open([bike, depositSchema.parse({ kind: 'deposit', id: id(), revision: 1, deleted: false, piggyId: bike.id, direction: 'in', amount: '12500', date: '2026-11-05', note: '' })]);
    await act(() => tree.update(<PiggySection />));
    expect(text()).toContain('SGD 125.00');
    await act(() => tree.root.findAll(node => node.type === Press && String(node.props.accessibilityLabel).startsWith('Bike'))[0].props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('Piggy', { id: bike.id });
  });
  it('stays closed without Everyday', async () => {
    mocks.model.everyday = 'locked';
    await act(() => { tree = create(<PiggyEditScreen navigation={nav} route={{ key: 'p', name: 'PiggyEdit', params: {} } as never} />); });
    expect(text()).toContain('part of Everyday, a Pro feature');
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe('creating a piggybank', () => {
  it('validates the goal and saves a counted piggybank with a weekly reminder, asking for notifications', async () => {
    await act(() => { tree = create(<PiggyEditScreen navigation={nav} route={{ key: 'p', name: 'PiggyEdit', params: {} } as never} />); });
    await act(() => field('Name').props.onChangeText('Japan 2027'));
    await act(() => field('Goal').props.onChangeText('0'));
    expect(button('Create piggybank').props.disabled).toBe(true);
    await act(() => field('Goal').props.onChangeText('2500'));
    await act(() => tree.root.findByType(Toggle).props.onValueChange(true));
    await act(() => tree.root.findByType(Segmented).props.onChange('weekly'));
    await act(() => tree.root.findAll(node => node.props.title === 'Fri')[0].props.onPress());
    await act(() => tree.root.findByType(DateTimePicker).props.onChange({}, new Date(2000, 0, 1, 8, 30)));
    expect(button('Create piggybank').props.disabled).toBe(false);
    await act(() => button('Create piggybank').props.onPress());
    const created = saved()[0] as Piggy;
    expect(created).toMatchObject({ kind: 'piggy', name: 'Japan 2027', currency: 'SGD', target: '250000', counts: true, start: '2026-11-10', end: '2027-02-10',
      reminder: { frequency: 'weekly', weekday: 6, hour: 8, minute: 30 } });
    expect(mocks.notify).toHaveBeenCalledOnce();
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith('Piggy', { id: created.id });
  });
  it('locks the spending choice when editing', async () => {
    const bike = piggy({ counts: true });
    open([bike]);
    await act(() => { tree = create(<PiggyEditScreen navigation={nav} route={{ key: 'p', name: 'PiggyEdit', params: { id: bike.id } } as never} />); });
    expect(tree.root.findByType(Toggle).props.disabled).toBe(true);
    await act(() => button('Save changes').props.onPress());
    expect(saved()[0]).toMatchObject({ id: bike.id, counts: true, revision: 1 });
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it('deletes deposits, keeps counted spending detached, then deletes the piggybank and closes both screens', async () => {
    const bike = piggy({ counts: true });
    const spending: Expense = expenseSchema.parse({ kind: 'expense', id: id(), revision: 1, deleted: false, tripId: null, piggyId: bike.id, amount: '1000', currency: 'SGD',
      homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Other', name: 'Bike', note: '', date: '2026-11-05', occurredAt: '2026-11-05T00:00:00Z', timezone: 'UTC' });
    const out = depositSchema.parse({ kind: 'deposit', id: id(), revision: 1, deleted: false, piggyId: bike.id, direction: 'out', amount: '500', date: '2026-11-06', note: '' });
    open([bike, spending, out]);
    await act(() => { tree = create(<PiggyEditScreen navigation={nav} route={{ key: 'p', name: 'PiggyEdit', params: { id: bike.id } } as never} />); });
    await act(() => button('Delete piggybank').props.onPress());
    expect(text()).toContain('1 deposit already counted as Everyday spending stay');
    await act(() => tree.root.findAllByType(Button).filter(node => node.props.title === 'Delete piggybank').at(-1)!.props.onPress());
    expect(saved().map(r => [r.kind, r.deleted, 'piggyId' in r && r.piggyId])).toEqual([['expense', false, false], ['deposit', true, bike.id], ['piggy', true, false]]);
    expect(mocks.pop).toHaveBeenCalledWith(2);
  });
});

describe('saving into a piggybank', () => {
  const screen = (bike: Piggy) => <PiggyScreen navigation={nav} route={{ key: 'p', name: 'Piggy', params: { id: bike.id } } as never} />;
  it('records counted money as an Everyday expense in the piggybank currency', async () => {
    const bike = piggy({ counts: true });
    open([bike]);
    await act(() => { tree = create(screen(bike)); });
    await act(() => button('Add money').props.onPress());
    await act(() => field('Amount').props.onChangeText('40'));
    await act(() => field('Note').props.onChangeText('Payday'));
    await act(() => button('Add to piggybank').props.onPress());
    expect(saved()[0]).toMatchObject({ kind: 'expense', tripId: null, piggyId: bike.id, amount: '4000', homeAmount: '4000', currency: 'SGD',
      category: 'Other', name: 'Bike', note: 'Payday', rate: { source: 'SGD', home: 'SGD', provider: 'Identity' } });
  });
  it('keeps uncounted deposits separate and never takes out more than is saved', async () => {
    const bike = piggy();
    const deposit = depositSchema.parse({ kind: 'deposit', id: id(), revision: 1, deleted: false, piggyId: bike.id, direction: 'in', amount: '3000', date: '2026-11-05', note: '' });
    open([bike, deposit]);
    await act(() => { tree = create(screen(bike)); });
    await act(() => button('Take out').props.onPress());
    await act(() => field('Amount').props.onChangeText('31'));
    expect(text()).toContain('You can take out up to SGD 30.00');
    await act(() => field('Amount').props.onChangeText('10'));
    await act(() => tree.root.findAllByType(Button).find(node => node.props.title === 'Take out' && !node.props.secondary)!.props.onPress());
    expect(saved()[0]).toMatchObject({ kind: 'deposit', piggyId: bike.id, direction: 'out', amount: '1000' });
    await act(() => tree.root.findAll(node => node.type === Press && String(node.props.accessibilityLabel).startsWith('Added'))[0].props.onPress());
    await act(() => button('Remove entry').props.onPress());
    expect(saved()[1]).toMatchObject({ id: deposit.id, deleted: true });
  });
  it('opens counted entries as expenses instead of deleting them here', async () => {
    const bike = piggy({ counts: true });
    const spending = expenseSchema.parse({ kind: 'expense', id: id(), revision: 1, deleted: false, tripId: null, piggyId: bike.id, amount: '1000', currency: 'SGD',
      homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Other', name: 'Bike', note: '', date: '2026-11-05', occurredAt: '2026-11-05T00:00:00Z', timezone: 'UTC' });
    open([bike, spending]);
    await act(() => { tree = create(screen(bike)); });
    expect(text()).toContain('SGD 10.00');
    await act(() => tree.root.findAll(node => node.type === Press && String(node.props.accessibilityLabel).startsWith('Added'))[0].props.onPress());
    expect(mocks.navigate).toHaveBeenCalledWith('ExpenseEdit', { id: spending.id });
  });
});
