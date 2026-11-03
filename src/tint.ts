import { countries, type Continent, type CountryCode } from './data/world';
import { tripCountries, type Trip } from './domain';

export const ELECTRIC = '#0055E8';
// Deep tones per continent, every one at least 4.9:1 against white so tinted heroes keep legible small type.
const families: Record<Continent, readonly string[]> = {
  AS: ['#D02F45', '#C2410C', '#B4235F'],
  EU: ['#2F55D4', '#4B3FC4', '#0E6BA8'],
  NA: ['#0F7A62', '#B4441F', '#2D5FCC'],
  SA: ['#13804A', '#B23A1E', '#8A3FB8'],
  AF: ['#A8501C', '#8A6A12', '#1D7A50'],
  OC: ['#0B7C8C', '#1F6FB8', '#0F7F6E'],
  AN: ['#2B6CB0', '#3D5A80', '#0E7490'],
};
export function countryTint(code: CountryCode) {
  const family = families[countries[code].continent];
  return family[(code.charCodeAt(0) + code.charCodeAt(1)) % family.length];
}
// A trip takes the user's chosen colour, else its first destination's; without either, its id picks a stable swatch.
export function tripTint(trip: Trip | null | undefined) {
  if (!trip) return ELECTRIC;
  if (trip.color) return trip.color;
  const first = tripCountries(trip)[0];
  if (first) return countryTint(first);
  const swatches = Object.values(tripColors);
  return swatches[parseInt(trip.id.slice(0, 8), 16) % swatches.length];
}
export const tripColors = {
  Red: '#D02F45', Orange: '#C2410C', Gold: '#8A6A12', Green: '#13804A', Teal: '#0B7C8C',
  Blue: '#2F55D4', Indigo: '#4B3FC4', Purple: '#8A3FB8', Magenta: '#B4235F',
};
export function shade(hex: string, amount = 0.38) {
  const channel = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount)).toString(16).padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
export function alpha(hex: string, opacity: number) {
  return `${hex}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;
}
