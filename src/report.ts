import Decimal from 'decimal.js';
import { amount, categoryTotals, dateFromISO, formatDay, money, total, type Currency, type Expense } from './domain';

export type Report = { title: string; subtitle: string; home: Currency; expenses: Expense[]; monthly?: boolean };

const escape = (v: string) => v.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const month = (date: string) => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(dateFromISO(date));

// A printable A4 summary. Totals only count expenses converted into `home`; the rest are listed but flagged.
export function reportHtml({ title, subtitle, home, expenses, monthly }: Report) {
  const live = expenses.filter(e => !e.deleted).sort((a, b) => a.date.localeCompare(b.date) || a.occurredAt.localeCompare(b.occurredAt));
  const counted = live.filter(e => e.homeAmount !== null && (e.rate?.home ?? home) === home);
  const spent = total(counted);
  const left = live.length - counted.length;
  const spread = categoryTotals(counted).filter(x => x.spent !== '0');
  const sections = live.reduce<{ name: string; items: Expense[] }[]>((groups, e) => {
    const name = monthly ? month(e.date) : '';
    const last = groups[groups.length - 1];
    if (last?.name === name) last.items.push(e); else groups.push({ name, items: [e] });
    return groups;
  }, []);
  const row = (e: Expense) => `<tr><td>${escape(formatDay(e.date))}</td><td>${escape(e.name || '\u2014')}</td><td>${escape(e.category)}</td>
    <td class="n">${escape(`${e.currency} ${amount(e.amount, e.currency)}`)}</td>
    <td class="n">${e.homeAmount === null ? '<span class="m">Not converted</span>' : escape(money(e.homeAmount, e.rate?.home ?? home))}</td></tr>`;
  const table = (items: Expense[]) => `<table class="x"><colgroup><col style="width:16%"><col><col style="width:16%"><col style="width:18%"><col style="width:18%"></colgroup>
    <thead><tr><th>Date</th><th>Name</th><th>Category</th><th class="n">Paid</th><th class="n">${escape(home)}</th></tr></thead>
    <tbody>${items.map(row).join('')}</tbody></table>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 10.5pt -apple-system, 'Helvetica Neue', sans-serif; color: #111; margin: 0; }
  h1 { font-size: 22pt; margin: 0; letter-spacing: -0.3pt; } h2 { font-size: 12pt; margin: 22pt 0 6pt; }
  .sub, .m { color: #6b6b70; } .sub { margin: 2pt 0 16pt; }
  .total { font-size: 26pt; font-weight: 700; font-variant-numeric: tabular-nums; margin: 0; }
  .label { font-size: 8pt; letter-spacing: 1pt; text-transform: uppercase; color: #6b6b70; margin: 0 0 2pt; }
  table { width: 100%; border-collapse: collapse; } .x { table-layout: fixed; } .x td { overflow-wrap: anywhere; } th, td { text-align: left; padding: 5pt 6pt; border-bottom: 0.5pt solid #e2e2e6; vertical-align: top; }
  th { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.6pt; color: #6b6b70; font-weight: 600; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } tr { page-break-inside: avoid; }
  footer { margin-top: 24pt; font-size: 8pt; color: #8e8e93; }
</style></head><body>
  <h1>${escape(title)}</h1><p class="sub">${escape(subtitle)}</p>
  <p class="label">Recorded spend</p><p class="total">${escape(money(spent, home))}</p>
  <p class="m">${live.length} ${live.length === 1 ? 'purchase' : 'purchases'}${left ? `. ${left} not counted in the total: not yet converted or valued in another currency.` : ''}</p>
  ${spread.length ? `<h2>Where it went</h2><table><tbody>${spread.map(({ category, spent: part }) =>
    `<tr><td>${escape(category)}</td><td class="n m" style="width:12%">${new Decimal(part).div(spent).mul(100).toFixed(0)}%</td><td class="n" style="width:18%">${escape(money(part, home))}</td></tr>`).join('')}</tbody></table>` : ''}
  ${sections.map(s => `<h2>${s.name ? `${escape(s.name)} <span class="m">\u00b7 ${escape(money(total(s.items.filter(e => (e.rate?.home ?? home) === home)), home))}</span>` : 'Expenses'}</h2>${table(s.items)}`).join('')}
  ${live.length ? '' : '<p class="m">No purchases recorded.</p>'}
  <footer>Made with Pouchy. Converted amounts use the rate saved with each expense.</footer>
</body></html>`;
}
