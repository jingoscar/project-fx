import { categoryTotals, currencyCountry, currencyFlags, dateFromISO, formatDay, localDate, major, money, pace, rateTrend, total, tripCountries, tripCurrencies, tripDays, tripStage,
  type Currency, type Expense, type Preferences, type Rate, type RecordData, type Trip } from './domain';
import { countryTint, tripTint } from './tint';
import Decimal from 'decimal.js';

const stageOrder = { active: 0, planned: 1, visited: 2 };

// The converter's currency first, then favourites: the pairs a widget can be set to.
export function widgetSources(source: Currency, home: Currency, favorites: Currency[]) {
  return [...new Set([source, ...favorites])].filter(code => code !== home).slice(0, 8);
}
function tripStatus(trip: Trip, today: string) {
  const stage = tripStage(trip, today);
  if (stage === 'visited') return 'Completed';
  const length = tripDays({ ...trip, completed: true });
  if (stage === 'active') return `Day ${Math.min(tripDays(trip, today), length)} of ${length}`;
  const until = Math.round((Date.parse(trip.start) - Date.parse(today)) / 86400000);
  return until === 1 ? 'Starts tomorrow' : `Starts in ${until} days`;
}
// "Hide trip spend" keeps trips on the widget but drops every amount.
// Guests keep no records, so their widget shows rates only and asks them to open Pouchy for the rest.
export function widgetSnapshot({ records, preferences, pro, signedIn = true, source, home, rates, previous = [], today = localDate(), now = new Date() }: {
  records: RecordData[]; preferences: Preferences; pro: boolean; signedIn?: boolean; source: Currency; home: Currency; rates: (Rate | null)[];
  /** Previous published rates, for the widget's up/down mark when it can't fetch them itself. */
  previous?: (Rate | null)[]; today?: string; now?: Date;
}) {
  const kept = signedIn ? records : [];
  const trips = kept.filter((r): r is Trip => r.kind === 'trip' && !r.deleted)
    .sort((a, b) => stageOrder[tripStage(a, today)] - stageOrder[tripStage(b, today)] || b.start.localeCompare(a.start)).slice(0, 20);
  const tintFor = (currency: Currency) => {
    const trip = trips.find(t => tripCurrencies(t).includes(currency));
    const country = currencyCountry(currency);
    return trip ? tripTint(trip) : country ? countryTint(country) : null;
  };
  const hidden = preferences.hideSpend;
  // Everyday totals use the same rule as the ledger: only expenses valued in the preferred home currency count.
  const everyday = kept.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === null && (r.rate?.home ?? home) === home);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = dateFromISO(today);
    day.setDate(day.getDate() - 6 + i);
    const date = localDate(day);
    const spent = everyday.filter(e => e.date === date);
    return { date, value: Number(major(total(spent), home)), count: spent.length };
  });
  return {
    version: 2, source, home, tripId: preferences.activeTrip ?? '', pro, updatedAt: now.toISOString(), flags: currencyFlags,
    everyday: pro && signedIn ? { home, days } : null,
    pairs: widgetSources(source, home, preferences.favorites).map(code => {
      const rate = rates.find(r => r?.source === code && r.home === home) ?? null;
      const before = previous.find(r => r?.source === code && r.home === home) ?? null;
      return { source: code, home, value: rate?.value ?? null, date: rate?.date ?? null, previous: rateTrend(rate, before) ? before!.value : null, tint: tintFor(code) };
    }),
    trips: trips.map(trip => {
      const expenses = kept.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === trip.id);
      const spent = total(expenses);
      const daily = pace(trip, spent, today)?.daily ?? null;
      return {
        id: trip.id, name: trip.name, tint: tripTint(trip), home: trip.home, stage: tripStage(trip, today), status: tripStatus(trip, today),
        flags: tripCountries(trip).slice(0, 3),
        dates: `${formatDay(trip.start)} \u2013 ${formatDay(trip.end)}`,
        spend: hidden ? null : money(spent, trip.home),
        daily: hidden || !pro || daily === null ? null : money(daily, trip.home),
        categories: hidden || !pro ? [] : categoryTotals(expenses).filter(x => x.spent !== '0')
          .sort((a, b) => new Decimal(b.spent).cmp(a.spent)).slice(0, 3).map(x => ({ name: x.category, amount: money(x.spent, trip.home) })),
      };
    }),
  };
}
