import Decimal from 'decimal.js';
import { categories, localDate, money, total, tripCountries, tripDays, type Expense, type RecordData, type Trip } from './domain';
import { countries } from './data/world';

export const STORY_VERSION = 2;
export type StoryKind = 'intro' | 'cast' | 'day' | 'receipt' | 'budget' | 'verdict';
export interface StoryItem {
  label: string;
  value: string;
  weight: number;
  highlight: boolean;
}
export interface StoryScene {
  version: 2;
  index: number;
  kind: StoryKind;
  durationMs: number;
  seed: number;
  trip: string;
  kicker: string;
  hook: string;
  reveal: string;
  payoff: string;
  detail: string;
  footnote: string;
  items: StoryItem[];
  background: string;
  ink: string;
}
const palettes: Record<StoryKind, readonly [string, string]> = {
  intro: ['#C6F447', '#152007'], cast: ['#7545EE', '#FFFFFF'], day: ['#FF7449', '#27120B'],
  receipt: ['#FFB9D7', '#301126'], budget: ['#C6F447', '#152007'], verdict: ['#253CE5', '#FFFFFF'],
};
const categoryCopy: Record<Expense['category'], { payoff: string; verdict: string }> = {
  Food: { payoff: 'THE MENU GOT\nTOP BILLING.', verdict: 'THE SIDE-DISH\nEDITION.' },
  Transport: { payoff: 'GETTING THERE\nHAD A BIG ROLE.', verdict: 'THE IN-TRANSIT\nEDITION.' },
  Stay: { payoff: 'THE ROOM WAS\nPART OF THE PLOT.', verdict: 'THE CHECKED-IN\nEDITION.' },
  Experiences: { payoff: 'THE PLOT HAD\nA TICKET PRICE.', verdict: 'THE PLOT-TWIST\nEDITION.' },
  Shopping: { payoff: 'THE SOUVENIRS\nHAD SCREEN TIME.', verdict: 'THE EXTRA-BAG\nEDITION.' },
  Other: { payoff: 'THE WILDCARD\nSTOLE THE SCENE.', verdict: 'THE WILDCARD\nEDITION.' },
};
const percent = (part: Decimal.Value, whole: Decimal.Value) =>
  `${new Decimal(part).div(whole).mul(100).toDecimalPlaces(0).toFixed(0)}%`;
const ratio = (part: Decimal.Value, whole: Decimal.Value) => new Decimal(part).div(whole).toNumber();
const item = (label: string, value: string, weight = 0, highlight = false): StoryItem => ({ label, value, weight, highlight });

// Only authored display fields cross into the renderer: never raw expenses, names or dates.
export function storyScenes(trip: Trip, records: RecordData[], showAmounts = true, today = localDate()): StoryScene[] {
  const expenses = records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === trip.id);
  const positive = expenses.filter(e => e.homeAmount !== null && new Decimal(e.homeAmount).gt(0));
  const sum = new Decimal(total(expenses));
  const missing = expenses.filter(e => e.homeAmount === null).length;
  const note = `${missing ? `${missing} unconverted ${missing === 1 ? 'entry' : 'entries'} excluded. ` : ''}From your log, not your bank.`;
  const future = trip.start > today;
  const ended = !future && (trip.completed || trip.end < today);
  const days = future ? Math.floor((Date.parse(trip.end) - Date.parse(trip.start)) / 86400000) + 1 : tripDays(trip, today);
  const places = tripCountries(trip);
  const destination = places.slice(0, 3).map(code => countries[code].name).join(' / ') +
    (places.length > 3 ? ` / +${places.length - 3} more` : '');
  const ranked = categories.map(category => ({ category, amount: new Decimal(total(positive.filter(e => e.category === category))) }))
    .filter(row => row.amount.gt(0)).sort((a, b) => b.amount.cmp(a.amount));
  const leader = ranked[0];
  const tied = ranked.length > 1 && ranked[1].amount.eq(leader.amount);
  const purchases = [...positive].sort((a, b) => new Decimal(b.homeAmount!).cmp(a.homeAmount!));
  const largest = purchases[0];
  let seed = 2166136261;
  for (const char of trip.id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  const scenes: StoryScene[] = [];
  const add = (kind: StoryKind, durationMs: number,
    copy: Pick<StoryScene, 'kicker' | 'hook' | 'reveal' | 'payoff' | 'detail' | 'footnote' | 'items'>) => {
    scenes.push({ version: STORY_VERSION, index: scenes.length, kind, durationMs, seed: (seed + Object.keys(palettes).indexOf(kind)) >>> 0,
      trip: trip.name, ...copy, background: palettes[kind][0], ink: palettes[kind][1] });
  };

  add('intro', 6000, {
    kicker: future ? 'COMING SOON' : ended ? 'THE TITLE SEQUENCE' : 'CURRENTLY IN PRODUCTION',
    hook: future ? 'EVERY TRIP\nSTARTS SOMEWHERE.' : 'THIS ONE\nDESERVES A TITLE.',
    reveal: trip.name,
    payoff: future ? 'CONSIDER THIS\nTHE TRAILER.' : 'STARRING YOU.\nOBVIOUSLY.',
    detail: destination || 'Your own change of scenery.',
    footnote: future ? 'This trip has not started yet.' : 'A replay of your trip log.',
    items: [item(future ? 'PLANNED' : ended ? 'TRIP LENGTH' : 'SO FAR', `${days} ${days === 1 ? 'DAY' : 'DAYS'}`)],
  });

  const hasCast = positive.length >= 3 && ranked.length >= 2;
  if (hasCast) add('cast', 7000, {
    kicker: 'THE CASTING CALL', hook: 'EVERY TRIP\nHAS A LEADING ROLE.',
    reveal: tied ? 'AN ENSEMBLE CAST.' : `${leader.category.toUpperCase()}\nTAKES THE LEAD.`,
    payoff: tied ? 'NO SOLO ACT.\nSHARED TOP BILLING.' : categoryCopy[leader.category].payoff,
    detail: tied ? 'Your highest-spend categories tied.' : `${percent(leader.amount, sum)} of converted logged spend went to ${leader.category.toLowerCase()}.`,
    footnote: note,
    items: ranked.slice(0, 3).map(row => item(row.category, percent(row.amount, sum), ratio(row.amount, sum), row.amount.eq(leader.amount))),
  });

  const byDay = new Map<string, Expense[]>();
  for (const expense of positive) {
    if (expense.date < trip.start || expense.date > trip.end || expense.date > today) continue;
    const entries = byDay.get(expense.date);
    if (entries) entries.push(expense);
    else byDay.set(expense.date, [expense]);
  }
  const daily = [...byDay].map(([date, entries]) => ({ date, entries, amount: new Decimal(total(entries)) }))
    .sort((a, b) => b.amount.cmp(a.amount) || a.date.localeCompare(b.date));
  const peak = daily[0];
  const dayTotal = daily.reduce((value, row) => value.add(row.amount), new Decimal(0));
  const dayNumber = (date: string) => Math.round((Date.parse(date) - Date.parse(trip.start)) / 86400000) + 1;
  const hasDay = daily.length >= 2 && peak.amount.gt(daily[1].amount) && peak.amount.div(dayTotal).gte('0.35');
  if (hasDay) add('day', 7000, {
    kicker: 'THE PLOT-TWIST DAY', hook: 'ONE DAY\nTURNED UP THE VOLUME.',
    reveal: `DAY ${dayNumber(peak.date)}`,
    payoff: 'THAT DAY HAD\nMAIN-CHARACTER ENERGY.',
    detail: `${percent(peak.amount, dayTotal)} of spending logged on recorded trip days.${showAmounts ? ` ${money(peak.amount.toFixed(0), trip.home)}.` : ''}`,
    footnote: `${daily.length > 7 ? 'Seven highest-spend days shown. ' : ''}Trip-date entries through today only. ${note}`,
    items: daily.slice(0, 7).sort((a, b) => a.date.localeCompare(b.date))
      .map(row => item(`DAY ${dayNumber(row.date)}`, percent(row.amount, dayTotal), ratio(row.amount, peak.amount), row.date === peak.date)),
  });

  if (positive.length >= 3 && largest && new Decimal(largest.homeAmount!).gt(purchases[1].homeAmount!)) {
    const big = new Decimal(largest.homeAmount!), rest = sum.sub(big);
    const repeatsCast = hasCast && leader.category === largest.category && leader.amount.eq(big);
    const repeatsDay = hasDay && peak.entries.length === 1 && peak.entries[0] === largest;
    if (!repeatsCast && !repeatsDay && (big.div(sum).gte('0.4') || rest.gte(big.mul(2)))) {
      const bigWins = big.gte(rest);
      add('receipt', 8000, {
        kicker: 'THE RECEIPT PLOT', hook: bigWins ? 'ONE PURCHASE.\nQUITE AN ENTRANCE.' : 'THE LITTLE ONES?\nTHEY ADDED UP.',
        reveal: bigWins ? `${percent(big, sum)}\nIN ONE PURCHASE.` : `${percent(rest, sum)}\nFROM THE REST.`,
        payoff: bigWins ? 'ONE LINE.\nA LOT OF THE STORY.' : 'THE SUPPORTING CAST\nDID THE HEAVY LIFTING.',
        detail: `Your biggest converted purchase was ${largest.category.toLowerCase()}. Compared with ${positive.length - 1} smaller purchases.`,
        footnote: note,
        items: [
          item('BIGGEST PURCHASE', showAmounts ? money(big.toFixed(0), trip.home) : percent(big, sum), ratio(big, sum), bigWins),
          item(`${positive.length - 1} SMALLER PURCHASES`, showAmounts ? money(rest.toFixed(0), trip.home) : percent(rest, sum), ratio(rest, sum), !bigWins),
        ],
      });
    }
  }

  if (trip.budget !== null && new Decimal(trip.budget).gt(0) && sum.gt(0) && !missing) {
    const budget = new Decimal(trip.budget), difference = budget.sub(sum), maximum = Decimal.max(budget, sum);
    const status = difference.gt(0) ? 'UNDER' : difference.lt(0) ? 'OVER' : 'EXACTLY ON';
    add('budget', 8000, {
      kicker: ended ? 'THE BUDGET ENDING' : 'THE BUDGET SO FAR',
      hook: 'THE PLAN.\nMEET THE RECEIPTS.',
      reveal: `${percent(sum, budget)}\nOF YOUR BUDGET.`,
      payoff: difference.gt(0) ? 'ROOM LEFT\nAFTER THE CREDITS.' : difference.lt(0) ? 'THE PLAN HAD\nAN ALTERNATE ENDING.' : 'A PHOTO\nFINISH.',
      detail: `${status} the budget${ended ? '' : ' so far'}${showAmounts && !difference.isZero() ? ` by ${money(difference.abs().toFixed(0), trip.home)}` : ''}. Recorded spending only.`,
      footnote: note,
      items: [
        item('THE PLAN', showAmounts ? money(budget.toFixed(0), trip.home) : '100%', ratio(budget, maximum)),
        item('THE LOG', showAmounts ? money(sum.toFixed(0), trip.home) : percent(sum, budget), ratio(sum, maximum), true),
      ],
    });
  }

  const flavour = ranked.length >= 4 ? 'THE VARIETY\nEDITION.' : tied ? 'THE ENSEMBLE\nEDITION.' :
    leader && positive.length >= 3 ? categoryCopy[leader.category].verdict : 'THE FIRST\nPAGE.';
  add('verdict', 6000, {
    kicker: future ? 'THE PREQUEL' : ended ? 'THE END CREDITS' : 'TO BE CONTINUED',
    hook: future ? 'THE PLANS ARE IN.' : 'IF THIS TRIP\nHAD A GENRE...',
    reveal: future ? 'THE PREQUEL.' : ended ? flavour : 'THE STORY\nSO FAR.',
    payoff: future ? 'THE OPENING SCENE\nIS STILL AHEAD.' : expenses.length ? 'YOUR TRIP.\nYOUR PARTICULAR PLOT.' : 'THE FIRST ENTRY\nGETS THE FIRST LINE.',
    detail: expenses.length ? `${expenses.length} logged ${expenses.length === 1 ? 'purchase' : 'purchases'}. ${ranked.length} categories with converted spending.` : 'No purchases logged yet. No invented highlights.',
    footnote: `${note} Made with Pouchy.`,
    items: [item('PURCHASES', `${expenses.length}`), item('CATEGORIES', `${ranked.length}`),
      item(showAmounts ? 'CONVERTED TOTAL' : 'PRIVACY', showAmounts ? money(sum.toFixed(0), trip.home) : 'AMOUNTS OFF')],
  });
  return scenes;
}
