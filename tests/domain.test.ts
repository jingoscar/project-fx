import { describe, expect, it } from 'vitest';
import { amount, boardRate, dayBefore, firstAlert, rateTrend, trendLabel, canCreateTrip, convert, convertBack, csv, finishDate, pace, rateText, tripCount, dateSchema, digits, money, mrz, mrzCheck, parseAmount, parseLink, rateAge, total, tripCountries, tripCurrencies, tripDays, tripSchema, tripStage, type Expense, type Rate, type Trip } from '../src/domain';

const rate: Rate = { source: 'JPY', home: 'SGD', value: '0.009', date: '2026-10-12', fetchedAt: '2026-10-12T00:00:00.000Z', provider: 'Frankfurter' };
const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', budget: null, start: '2026-10-05', end: '2026-10-12', completed: false, deleted: false, revision: 1, currencies: [], countries: [], budgets: {} };
export const expense: Expense = { kind: 'expense', id: '22222222-2222-4222-8222-222222222222', tripId: trip.id, revision: 1, deleted: false,
  amount: '2400', currency: 'JPY', homeAmount: '2160', rate, fee: '0', actual: false, category: 'Food', name: '=HYPERLINK("bad")', note: 'a,"b"\nc', date: '2026-10-12', occurredAt: '2026-10-12T00:00:00.000Z', timezone: 'Asia/Tokyo', source: 'manual', review: false };
describe('money contract', () => {
  it('honors zero, two and three minor-unit digits', () => {
    expect(digits('JPY')).toBe(0); expect(digits('USD')).toBe(2); expect(digits('KWD')).toBe(3);
    expect(parseAmount('1.234', 'KWD', 'en-US')).toBe('1234');
    expect(() => parseAmount('1.2', 'JPY')).toThrow();
  });
  it('converts decimal-exactly and rounds only the destination', () => {
    expect(convert('2400', 'JPY', 'SGD', rate)).toBe('2160');
    expect(convert('1', 'JPY', 'SGD', { ...rate, value: '0.005' })).toBe('1');
  });
  it('passes identity through and refuses unknown or mismatched rates', () => {
    expect(convert('2400', 'SGD', 'SGD', null)).toBe('2400');
    expect(() => convert('1', 'JPY', 'SGD', null)).toThrow();
    expect(() => convert('1', 'EUR', 'SGD', rate)).toThrow();
    expect(convertBack('2160', 'SGD', 'JPY', rate)).toBe('2400');
    expect(convertBack('2400', 'SGD', 'SGD', null)).toBe('2400');
    expect(() => convertBack('2160', 'JPY', 'SGD', rate)).toThrow();
  });
  it('validates localized input and rejects grouping/ambiguous input', () => {
    expect(parseAmount('12,34', 'EUR', 'de-DE')).toBe('1234');
    for (const input of ['1,234', '1e3', '-1', 'NaN', 'Infinity', '1234567890123', '1.234.50', '']) {
      expect(() => parseAmount(input, 'USD', 'en-US')).toThrow();
    }
    expect(money('99999999999999', 'SGD')).toBe('SGD 999,999,999,999.99');
    expect(money('123450', 'SGD', { locale: 'de-DE' })).toBe('SGD 1.234,50');
    expect(money('123456750', 'INR', { locale: 'en-IN' })).toBe('INR 12,34,567.50');
    expect(money('1200', 'JPY', { locale: 'en-US' })).toBe('JPY 1,200');
    expect(money('-50', 'SGD', { locale: 'en-US' })).toBe('SGD -0.50');
    expect(money('1234000', 'SGD', { compact: true, locale: 'en-US' })).toBe('SGD 12.3K');
    expect(money('999999', 'SGD', { compact: true, locale: 'en-US' })).toBe('SGD 9,999.99');
    expect(amount('99995000', 'SGD', { compact: true, locale: 'en-US' })).toBe('1M');
    expect(rateText({ source: 'JPY', home: 'SGD', value: '0.00891234' }, 'en-US')).toBe('1 JPY = 0.0089123 SGD');
    expect(rateText({ source: 'SGD', home: 'IDR', value: '12345.678' }, 'de-DE')).toBe('1 SGD = 12.346 IDR');
  });
  it('retains saved totals, excludes deleted and unconverted expenses', () => {
    expect(total([expense, { ...expense, deleted: true }, { ...expense, homeAmount: null }])).toBe('2160');
    expect(total([{ ...expense, rate: { ...rate, value: '2' } }])).toBe('2160');
  });
  it('validates calendar dates and inclusive elapsed days', () => {
    expect(dateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(tripDays(trip, '2026-10-07')).toBe(3);
    expect(tripDays(trip, '2026-10-20')).toBe(8);
    expect(tripDays(trip, '2026-10-01')).toBe(1);
    expect(rateAge(rate, '2026-10-20')).toBe(8);
  });
  it('exports original and snapshot values with safe CSV escaping', () => {
    const output = csv(trip, [expense]);
    expect(output).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(output).toContain('"21.60"');
    expect(output).toContain('"a,""b""\nc"');
    const usd = csv({ home: 'SGD' }, [{ ...expense, rate: { ...rate, home: 'USD' }, homeAmount: '1600' }]);
    expect(usd).toContain('"USD","16.00"');
  });
  it('only accepts Pouchy conversion deep links', () => {
    expect(parseLink('https://example.com/convert')).toBeNull();
    expect(parseLink(`pouchy://convert?trip=${trip.id}&source=JPY`)).toEqual({ screen: 'convert', trip: trip.id, source: 'JPY', home: null, expense: null });
    expect(parseLink(`pouchy://trip?trip=${trip.id}`)).toEqual({ screen: 'trip', trip: trip.id, source: null, home: null, expense: null });
    expect(parseLink('pouchy://convert?source=BAD&trip=bad&home=XXX')).toEqual({ screen: 'convert', trip: null, source: null, home: null, expense: null });
    expect(parseLink('pouchy://convert?source=SGD&home=JPY')).toMatchObject({ screen: 'convert', source: 'SGD', home: 'JPY' });
    expect(parseLink('pouchy://logged?expense=44444444-4444-4444-8444-44444444444A')).toMatchObject({ screen: 'logged', expense: '44444444-4444-4444-8444-44444444444a' });
    expect(parseLink('pouchy://logged?expense=nope')).toMatchObject({ screen: 'logged', expense: null });
    expect(parseLink('pouchy://everyday')).toMatchObject({ screen: 'everyday', trip: null });
  });
});
describe('passport', () => {
  it('reads trips saved before countries and currencies existed', () => {
    const { currencies, countries, ...legacy } = trip;
    const parsed = tripSchema.parse(legacy);
    expect(parsed.currencies).toEqual([]);
    expect(tripCurrencies(parsed)).toEqual(['JPY']);
    expect(tripCountries(parsed)).toEqual(['jp']);
    expect(tripCountries({ ...parsed, source: 'EUR' })).toEqual([]);
    expect(tripCountries({ ...parsed, source: 'USD' })).toEqual([]);
    expect(tripCountries({ ...parsed, source: 'EUR', countries: ['fr', 'it'] })).toEqual(['fr', 'it']);
    expect(() => tripSchema.parse({ ...trip, countries: ['zz'] })).toThrow();
  });
  it('keeps the primary currency first without duplicates', () => {
    expect(tripCurrencies({ ...trip, source: 'EUR', currencies: ['EUR', 'CHF', 'EUR'] })).toEqual(['EUR', 'CHF']);
  });
  it('classifies trips by stage', () => {
    expect(tripStage(trip, '2026-10-01')).toBe('planned');
    expect(tripStage(trip, '2026-10-05')).toBe('active');
    expect(tripStage({ ...trip, completed: true }, '2026-10-01')).toBe('visited');
    expect(finishDate(trip, '2026-10-08')).toBe('2026-10-08');
    expect(finishDate(trip, '2026-10-20')).toBe('2026-10-12');
    expect(finishDate(trip, '2026-10-01')).toBe('2026-10-05');
  });
  it('computes ICAO 9303 check digits', () => {
    expect(mrzCheck('L898902C3')).toBe('6');
    expect(mrzCheck('740812')).toBe('2');
    expect(mrzCheck('120415')).toBe('9');
    expect(mrzCheck('ZE184226B<<<<<')).toBe('1');
    expect(mrzCheck('L898902C36' + '7408122' + '1204159' + 'ZE184226B<<<<<1')).toBe('0');
  });
  it('builds two 44-character MRZ lines', () => {
    const lines = mrz({ nation: 'SGP', document: 'PFX012003', issued: '2026-10-05', expires: '2026-10-12', personal: '12C3T40D' });
    expect(lines.map(l => l.length)).toEqual([44, 44]);
    expect(lines[0]).toBe('P<SGPPOUCHY<<TRAVELLER' + '<'.repeat(22));
    expect(lines[1]).toMatch(/^[A-Z0-9<]{44}$/);
    expect(lines[1].slice(0, 10)).toBe(`PFX012003${mrzCheck('PFX012003')}`);
    expect(lines[1].slice(13, 20)).toBe(`261005${mrzCheck('261005')}`);
  });
});
describe('date inputs', () => {
  it('maps stored calendar dates to local-midnight picker values and back without drift', async () => {
    const { dateFromISO, localDate } = await import('../src/domain');
    for (const day of ['2026-01-01', '2026-03-29', '2026-10-25', '2024-02-29', '2026-12-31']) expect(localDate(dateFromISO(day))).toBe(day);
    const fallback = new Date(2026, 4, 9, 23, 59);
    expect(localDate(dateFromISO('2026-02-30', fallback))).toBe('2026-05-09');
    expect(localDate(dateFromISO('', fallback))).toBe('2026-05-09');
  });
  it('picks a range tap by tap, never letting the end precede the start', async () => {
    const { pickRange } = await import('../src/domain');
    const complete = { start: '2026-10-05', end: '2026-10-12' };
    const waiting = pickRange(complete, '2026-10-20');
    expect(waiting).toEqual({ start: '2026-10-20', end: null });
    expect(pickRange(waiting, '2026-10-18')).toBe(waiting);
    expect(pickRange(waiting, '2026-10-20')).toEqual({ start: '2026-10-20', end: '2026-10-20' });
    expect(pickRange(waiting, '2026-11-02')).toEqual({ start: '2026-10-20', end: '2026-11-02' });
  });
  it('counts range days inclusively across DST and month ends', async () => {
    const { spanDays } = await import('../src/domain');
    expect(spanDays('2026-10-20', '2026-10-20')).toBe(1);
    expect(spanDays('2026-03-28', '2026-03-30')).toBe(3);
    expect(spanDays('2026-12-30', '2027-01-02')).toBe(4);
  });
  it('lays out six-week months from the locale week start', async () => {
    const { monthGrid, shiftMonth } = await import('../src/domain');
    // 1 Nov 2026 is a Sunday.
    const sunday = monthGrid('2026-11', 0);
    expect(sunday).toHaveLength(42);
    expect(sunday[0]).toBe('2026-11-01');
    expect(sunday[29]).toBe('2026-11-30');
    expect(sunday[30]).toBeNull();
    const monday = monthGrid('2026-11', 1);
    expect(monday.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(monthGrid('2024-02', 0).filter(Boolean)).toHaveLength(29);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('formats ranges compactly without repeating the shared month or year', async () => {
    const { formatRange } = await import('../src/domain');
    expect(formatRange('2026-10-12', '2026-10-12', 'en-GB')).toBe('12 Oct 2026');
    expect(formatRange('2026-10-12', '2026-10-20', 'en-GB')).toBe('12 \u2013 20 Oct 2026');
    expect(formatRange('2026-10-28', '2026-11-03', 'en-GB')).toBe('28 Oct \u2013 3 Nov 2026');
    expect(formatRange('2026-12-28', '2027-01-03', 'en-GB')).toBe('28 Dec 2026 \u2013 3 Jan 2027');
  });
  it('clamps picked dates to their bounds', async () => {
    const { clampDate } = await import('../src/domain');
    expect(clampDate('2026-10-30', undefined, '2026-10-28')).toBe('2026-10-28');
    expect(clampDate('2026-10-01', '2026-10-05')).toBe('2026-10-05');
    expect(clampDate('2026-10-10', '2026-10-05', '2026-10-28')).toBe('2026-10-10');
  });
  it('flags expenses outside the trip window, inclusive of both ends', async () => {
    const { outsideTrip } = await import('../src/domain');
    const window = { start: '2026-10-05', end: '2026-10-12' };
    expect(outsideTrip('2026-10-05', window)).toBe(false);
    expect(outsideTrip('2026-10-12', window)).toBe(false);
    expect(outsideTrip('2026-10-04', window)).toBe(true);
    expect(outsideTrip('2026-10-13', window)).toBe(true);
  });
  it('formats days for display and leaves invalid input untouched', async () => {
    const { formatDay } = await import('../src/domain');
    expect(formatDay('2026-10-05', 'en-GB')).toBe('5 Oct 2026');
    expect(formatDay('bad')).toBe('bad');
  });
});

describe('free trip limit', () => {
  const trips = (n: number, deleted = false) => Array.from({ length: n }, (_, i) => ({ ...trip, id: `11111111-1111-4111-8111-11111111111${i}`, deleted }));
  it('allows three trips on free and never counts deleted ones', () => {
    expect(canCreateTrip([], false)).toBe(true);
    expect(canCreateTrip(trips(2), false)).toBe(true);
    expect(canCreateTrip(trips(3), false)).toBe(false);
    expect(canCreateTrip([...trips(2), ...trips(1, true), expense], false)).toBe(true);
    expect(tripCount([...trips(3), expense])).toBe(3);
  });
  it('is unlimited with Pro', () => {
    expect(canCreateTrip(trips(9), true)).toBe(true);
  });
  it('reads trips saved before category budgets existed', () => {
    const { budgets, ...legacy } = trip;
    expect(tripSchema.parse(legacy).budgets).toEqual({});
    expect(tripSchema.parse({ ...trip, budgets: { Food: '5000' } }).budgets).toEqual({ Food: '5000' });
  });
});
describe('budget pacing', () => {
  const budgeted = { ...trip, budget: '80000' };
  it('splits what is left across the remaining days, today included', () => {
    expect(pace(budgeted, '20000', '2026-10-08')).toEqual({ remaining: '60000', daysLeft: 5, daily: '12000', expected: '40000', status: 'steady' });
  });
  it('flags spending ahead of an even plan and over budget', () => {
    expect(pace(budgeted, '50000', '2026-10-08')?.status).toBe('fast');
    expect(pace(budgeted, '90000', '2026-10-08')).toMatchObject({ remaining: '-10000', daily: '0', status: 'over' });
  });
  it('handles trips that have not started or are finished', () => {
    expect(pace(budgeted, '0', '2026-10-01')).toMatchObject({ daysLeft: 8, daily: '10000', status: 'upcoming' });
    expect(pace({ ...budgeted, completed: true }, '20000', '2026-10-20')).toMatchObject({ daysLeft: 0, daily: null, status: 'steady' });
    expect(pace(trip, '20000')).toBeNull();
  });
});

describe('board rates', () => {
  it('scales tiny rates to a readable unit and trims big ones', () => {
    expect(boardRate('4.53592', 'en-US')).toEqual({ unit: '1', value: '4.536' });
    expect(boardRate('0.025742', 'en-US')).toEqual({ unit: '100', value: '2.574' });
    expect(boardRate('0.0000835', 'en-US')).toEqual({ unit: '100,000', value: '8.35' });
    expect(boardRate('165.327', 'en-US')).toEqual({ unit: '1', value: '165' });
    expect(boardRate('17234.5', 'en-US')).toEqual({ unit: '1', value: '17,235' });
  });
  it('says when the first rate alert arrives, matching the 9:00 to 11:59 claim window', () => {
    const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, 1 + day, hour, minute); // 1 Nov 2026 is a Sunday
    expect(firstAlert('daily', at(2, 8, 30))).toBe('today around 9:00');
    expect(firstAlert('daily', at(2, 11, 4))).toBe('within the hour');
    expect(firstAlert('daily', at(2, 11, 5))).toBe('tomorrow around 9:00');
    expect(firstAlert('daily', at(2, 16))).toBe('tomorrow around 9:00');
    expect(firstAlert('weekly', at(1, 8))).toBe('today around 9:00');
    expect(firstAlert('weekly', at(1, 10))).toBe('within the hour');
    expect(firstAlert('weekly', at(1, 15))).toBe('next Monday around 9:00');
    expect(firstAlert('weekly', at(3, 8))).toBe('Monday around 9:00');
    expect(firstAlert('weekly', at(0, 20))).toBe('tomorrow around 9:00');
  });
  it('compares the latest rate with the previous published one', () => {
    const at = (value: string, date: string, provider: Rate['provider'] = 'Frankfurter'): Rate => ({ source: 'JPY', home: 'SGD', value, date, provider, fetchedAt: '2026-11-04T00:00:00.000Z' });
    expect(dayBefore('2026-11-02')).toBe('2026-11-01');
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
    expect(rateTrend(at('0.0082', '2026-11-03'), at('0.0081', '2026-10-31'))).toEqual({ direction: 'up', percent: '1.23' });
    expect(rateTrend(at('0.0080', '2026-11-03'), at('0.0081', '2026-11-02'))?.direction).toBe('down');
    expect(rateTrend(at('0.0081', '2026-11-03'), at('0.0081', '2026-11-02'))).toEqual({ direction: 'flat', percent: '0.00' });
    expect(rateTrend(at('0.0082', '2026-11-03', 'Manual'), at('0.0081', '2026-11-02'))).toBeNull();
    expect(rateTrend(at('0.0082', '2026-11-03'), at('0.0081', '2026-11-03'))).toBeNull();
    expect(rateTrend(at('0.0082', '2026-11-03'), { ...at('0.0081', '2026-11-02'), home: 'USD' })).toBeNull();
    expect(rateTrend(at('0.0082', '2026-11-03'), null)).toBeNull();
    expect(trendLabel({ direction: 'up', percent: '1.23' })).toBe('Up 1.23% since the previous rate');
    expect(trendLabel({ direction: 'down', percent: '0.00' })).toBe('Down less than 0.01% since the previous rate');
    expect(trendLabel(null)).toBe('No earlier rate to compare');
  });
});
