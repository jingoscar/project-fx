import { describe, expect, it } from 'vitest';
import { countryCodes } from '../src/data/world';
import { ELECTRIC, countryTint, shade, tripColors, tripTint } from '../src/tint';
import type { Trip } from '../src/domain';

const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'EUR', budget: null, start: '2026-10-05', end: '2026-10-12', completed: false, deleted: false, revision: 1, currencies: [], countries: [], budgets: {} };
const luminance = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

describe('destination tint', () => {
  it('keeps white small type legible (WCAG AA) on every country tint', () => {
    for (const code of countryCodes) expect(1.05 / (luminance(countryTint(code)) + 0.05)).toBeGreaterThanOrEqual(4.5);
    for (const hex of Object.values(tripColors)) expect(1.05 / (luminance(hex) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
  it('prefers the chosen colour, then the first destination, then a stable swatch', () => {
    expect(tripTint({ ...trip, countries: ['jp'], color: '#13804A' })).toBe('#13804A');
    expect(tripTint({ ...trip, countries: ['jp', 'fr'] })).toBe(countryTint('jp'));
    expect(Object.values(tripColors)).toContain(tripTint(trip));
    expect(tripTint(trip)).not.toBe(tripTint({ ...trip, id: '22222222-2222-4222-8222-222222222222' }));
    expect(tripTint(null)).toBe(ELECTRIC);
  });
  it('darkens without changing hue order', () => {
    expect(shade('#808080', 0.5)).toBe('#404040');
  });
});
