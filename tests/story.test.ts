import { describe, expect, it } from 'vitest';
import { expenseSchema, tripSchema, type Expense, type Trip } from '../src/domain';
import { STORY_VERSION, storyScenes } from '../src/story';

const trip: Trip = tripSchema.parse({ kind: 'trip', id: '00000000-0000-4000-8000-000000000001', revision: 1, deleted: false,
  name: 'Tokyo after dark', home: 'SGD', source: 'JPY', start: '2026-11-01', end: '2026-11-04',
  budget: '20000', completed: true, countries: ['jp'] });
const expense = (patch: Partial<Expense> = {}): Expense => expenseSchema.parse({
  kind: 'expense', id: '00000000-0000-4000-8000-000000000002', revision: 1, deleted: false, tripId: trip.id,
  amount: '1000', currency: 'SGD', homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Food',
  name: 'PRIVATE MERCHANT', note: 'PRIVATE NOTE', date: '2026-11-02', occurredAt: '2026-11-02T10:00:00Z', timezone: 'Asia/Singapore', ...patch,
});
const rich = [
  expense({ homeAmount: '3000', date: '2026-11-01' }),
  expense({ homeAmount: '6000', category: 'Stay' }),
  expense({ homeAmount: '2000', category: 'Stay' }),
  expense(),
  expense({ category: 'Transport', date: '2026-11-03' }),
  expense({ category: 'Experiences', date: '2026-11-04' }),
].map((record, index) => ({ ...record, id: `00000000-0000-4000-8000-${String(index + 10).padStart(12, '0')}` }));
const build = (records = rich, patch: Partial<Trip> = {}, amounts = true) => storyScenes({ ...trip, ...patch }, records, amounts, '2026-11-10');

describe('authored trip mini-films', () => {
  it('creates six distinct, deterministic storyboards with authored 6–8 second durations', () => {
    const scenes = build();
    expect(scenes).toEqual(build([...rich].reverse()));
    expect(scenes.map(s => s.kind)).toEqual(['intro', 'cast', 'day', 'receipt', 'budget', 'verdict']);
    expect(scenes.map(s => s.durationMs)).toEqual([6000, 7000, 7000, 8000, 8000, 6000]);
    expect(scenes.map(s => s.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(scenes.map(s => s.hook)).size).toBe(6);
    expect(new Set(scenes.map(s => s.payoff)).size).toBe(6);
    expect(scenes.every(s => s.version === STORY_VERSION)).toBe(true);
    expect(scenes[0].reveal).toBe(trip.name);
    expect(scenes[0].items[0].value).toBe('4 DAYS');
    expect(scenes[1].items[0]).toMatchObject({ label: 'Stay', value: '57%', highlight: true });
    expect(scenes[2].reveal).toBe('DAY 2');
    expect(scenes[2].detail).toContain('64%');
    expect(scenes[3].items[0].value).toContain('60.00');
    expect(scenes[4].reveal).toBe('70%\nOF YOUR BUDGET.');
    expect(scenes[5].reveal).toBe('THE VARIETY\nEDITION.');
    expect(scenes[5].items[2].value).toContain('140.00');
  });
  it('keeps private fields out of every renderer/export payload', () => {
    const json = JSON.stringify(build());
    for (const privateValue of ['PRIVATE MERCHANT', 'PRIVATE NOTE', ...rich.map(e => e.id), trip.id,
      trip.start, trip.end, rich[0].occurredAt, 'Asia/Singapore']) expect(json).not.toContain(privateValue);
    expect(json).toContain(trip.name);
    expect(json).toContain('Japan');
  });
  it('hides money without removing, reordering or retiming films or changing graphics', () => {
    const shown = build(), hidden = build(rich, {}, false);
    expect(JSON.stringify(hidden)).not.toContain('SGD');
    expect(JSON.stringify(hidden)).not.toContain('60.00');
    expect(JSON.stringify(hidden)).not.toContain('140.00');
    expect(hidden.map(s => [s.kind, s.durationMs, s.items.map(i => i.weight)]))
      .toEqual(shown.map(s => [s.kind, s.durationMs, s.items.map(i => i.weight)]));
    expect(hidden.find(s => s.kind === 'receipt')!.items[0].value).toBe('43%');
    expect(hidden.find(s => s.kind === 'budget')!.items[0].value).toBe('100%');
    expect(hidden.at(-1)!.items[2].value).toBe('AMOUNTS OFF');
  });
  it('ignores deleted/unrelated purchases, discloses missing conversions and omits the budget verdict', () => {
    const scenes = build([...rich, expense({ deleted: true, homeAmount: '90000' }),
      expense({ tripId: null, homeAmount: '80000' }), expense({ homeAmount: null })]);
    expect(scenes.some(s => s.kind === 'budget')).toBe(false);
    expect(scenes.at(-1)!.items[0].value).toBe('7');
    expect(scenes.at(-1)!.items[2].value).toContain('140.00');
    expect(scenes.find(s => s.kind === 'cast')!.footnote).toContain('1 unconverted entry excluded');
  });
  it('uses only an opening and closing for thin, empty, zero or unconverted logs', () => {
    for (const records of [[], [expense()], [expense({ homeAmount: null })], [expense({ homeAmount: '0' })]]) {
      const scenes = build(records, { budget: null });
      expect(scenes.map(s => s.kind)).toEqual(['intro', 'verdict']);
      expect(JSON.stringify(scenes)).not.toMatch(/NaN|Infinity|undefined/);
      expect(scenes.at(-1)!.reveal).toBe('THE FIRST\nPAGE.');
    }
    expect(build([], { budget: null }).at(-1)!.detail).toContain('No purchases logged');
  });
  it('does not fabricate a unique leading category or day when the totals tie', () => {
    const records = [expense({ category: 'Food', date: '2026-11-01' }),
      expense({ category: 'Stay', date: '2026-11-01' }), expense({ category: 'Food' }), expense({ category: 'Stay' })];
    const scenes = build(records);
    expect(scenes.find(s => s.kind === 'cast')!.reveal).toBe('AN ENSEMBLE CAST.');
    expect(scenes.find(s => s.kind === 'cast')!.items.every(i => i.highlight)).toBe(true);
    expect(scenes.some(s => s.kind === 'day' || s.kind === 'receipt')).toBe(false);
  });
  it('requires a 35% peak day and never uses dates outside the trip', () => {
    const records = [expense({ homeAmount: '3500', date: '2026-11-01' }),
      expense({ homeAmount: '3300' }), expense({ homeAmount: '3200', date: '2026-11-03' })];
    expect(build(records).find(s => s.kind === 'day')!.reveal).toBe('DAY 1');
    expect(build([expense({ ...records[0], homeAmount: '3499' }), expense({ ...records[1], homeAmount: '3301' }), records[2]])
      .some(s => s.kind === 'day')).toBe(false);
    const scenes = build([...records, expense({ homeAmount: '99999', date: '2026-10-31' }), expense({ homeAmount: '99999', date: '2026-11-05' })]);
    expect(scenes.find(s => s.kind === 'day')!.reveal).toBe('DAY 1');
    expect(scenes.find(s => s.kind === 'day')!.items).toHaveLength(3);
  });
  it('bounds long-trip charts to seven highest-spend days and labels that selection', () => {
    const records = Array.from({ length: 10 }, (_, n) => expense({
      date: `2026-11-${String(n + 1).padStart(2, '0')}`, homeAmount: n === 9 ? '10000' : '1000',
    }));
    const scene = build(records, { end: '2026-11-20' }).find(s => s.kind === 'day')!;
    expect(scene.items).toHaveLength(7);
    expect(scene.footnote).toContain('Seven highest-spend days shown');
    expect(scene.items.at(-1)).toMatchObject({ label: 'DAY 10', highlight: true, weight: 1 });
  });
  it('omits a receipt film that would repeat the category or single-purchase peak-day reveal', () => {
    const categoryDuplicate = [expense({ homeAmount: '8000', category: 'Stay' }), expense(), expense()];
    expect(build(categoryDuplicate).some(s => s.kind === 'cast')).toBe(true);
    expect(build(categoryDuplicate).some(s => s.kind === 'receipt')).toBe(false);
    const dayDuplicate = [expense({ homeAmount: '8000', date: '2026-11-01' }), expense(), expense()];
    expect(build(dayDuplicate).some(s => s.kind === 'day')).toBe(true);
    expect(build(dayDuplicate).some(s => s.kind === 'receipt')).toBe(false);
  });
  it('only includes a receipt comparison at the authored contrast thresholds', () => {
    const hasReceipt = (amounts: string[]) =>
      build(amounts.map(homeAmount => expense({ homeAmount }))).some(s => s.kind === 'receipt');
    expect(hasReceipt(['4000', '3000', '3000'])).toBe(true);
    expect(hasReceipt(['3999', '3000', '3001'])).toBe(false);
    expect(hasReceipt(['3000', '2500', '2000', '1500'])).toBe(true);
    expect(hasReceipt(['3001', '2500', '2000', '1500'])).toBe(false);
    expect(hasReceipt(['4000', '1000'])).toBe(false);
  });
  it('writes accurate under, over and exact-budget endings without dividing by zero', () => {
    expect(build(rich, { budget: '14000' }).find(s => s.kind === 'budget')!.detail).toContain('EXACTLY ON');
    const over = build(rich, { budget: '10000' }).find(s => s.kind === 'budget')!;
    expect(over.reveal).toBe('140%\nOF YOUR BUDGET.');
    expect(over.detail).toContain('OVER the budget by SGD 40.00');
    expect(over.items[1].weight).toBe(1);
    for (const budget of [null, '0']) expect(build(rich, { budget }).some(s => s.kind === 'budget')).toBe(false);
  });
  it('describes future and ongoing trips honestly, excluding future days from the day story', () => {
    const future = build([], { completed: false, start: '2026-12-01', end: '2026-12-06' });
    expect(future[0].items[0]).toMatchObject({ label: 'PLANNED', value: '6 DAYS' });
    expect(future[0].footnote).toContain('not started');
    expect(future.at(-1)!.reveal).toBe('THE PREQUEL.');
    const ongoing = build([...rich, expense({ homeAmount: '999999', date: '2026-11-11' })], { completed: false, end: '2026-11-20' });
    expect(ongoing.at(-1)!.reveal).toBe('THE STORY\nSO FAR.');
    expect(ongoing.find(s => s.kind === 'day')!.reveal).toBe('DAY 2');
    expect(ongoing.find(s => s.kind === 'budget')!.detail).toContain('so far');
  });
  it('keeps long, non-Latin names, extreme amounts and all scene payloads bounded', () => {
    const scenes = build([...rich, expense({ homeAmount: '999999999999999999' })],
      { name: '東京と京都 — '.repeat(8), countries: ['jp', 'kr', 'sg', 'th'], budget: '1' });
    expect(scenes[0].reveal).toContain('東京');
    expect(scenes[0].detail).toContain('+1 more');
    for (const scene of scenes) {
      expect(new TextEncoder().encode(JSON.stringify(scene)).length).toBeLessThan(16384);
      expect(scene.seed).toBeGreaterThanOrEqual(0);
      expect(scene.seed).toBeLessThanOrEqual(0xFFFFFFFF);
      for (const value of [scene.trip, scene.kicker, scene.hook, scene.reveal, scene.payoff, scene.detail, scene.footnote])
        expect(value.length).toBeLessThanOrEqual(400);
      for (const item of scene.items) {
        expect(item.weight).toBeGreaterThanOrEqual(0);
        expect(item.weight).toBeLessThanOrEqual(1);
        expect(item.value.length).toBeLessThanOrEqual(80);
      }
    }
  });
});
