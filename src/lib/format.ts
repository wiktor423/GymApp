import type { Kind, SetInput } from './types';

export const num = (n: number, digits = 1) =>
  n.toLocaleString('pl-PL', { maximumFractionDigits: digits, useGrouping: 'always' as never });

export const parseNum = (s: string) => {
  const t = s.replace(/\s/g, '').replace(',', '.');
  return t === '' ? NaN : Number(t);
};

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10;
  const h = n % 100;
  if (n === 1) return one;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

export function setText(s: SetInput, kind: Kind) {
  if (kind === 'time') return s.kg ? `${num(s.kg, 2)} kg × ${s.reps} s` : `${s.reps} s`;
  if (kind === 'bodyweight') return s.kg ? `+${num(s.kg, 2)} × ${s.reps}` : `${s.reps}`;
  return `${num(s.kg, 2)} × ${s.reps}`;
}

// --- daty: zawsze lokalne 'RRRR-MM-DD', liczone w południe, żeby nie wpaść w zmianę czasu

export const toDate = (iso: string) => new Date(`${iso}T12:00:00`);
export const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayIso = () => toIso(new Date());
export const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};
export const daysBetween = (a: string, b: string) => Math.round((+toDate(b) - +toDate(a)) / 864e5);

/** Ukończone lata. */
export const ageOn = (born: string, day: string) =>
  Number(day.slice(0, 4)) - Number(born.slice(0, 4)) - (day.slice(5) < born.slice(5) ? 1 : 0);

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('pl-PL', o);
  return (iso: string) => f.format(toDate(iso));
};
export const dayMonth = fmt({ day: 'numeric', month: 'long' });
export const dayShort = fmt({ day: 'numeric', month: 'short' });
export const dayYear = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const weekday = fmt({ weekday: 'long' });
export const weekdayShort = fmt({ weekday: 'short' });
export const monthName = fmt({ month: 'long' });
export const monthShort = fmt({ month: 'short' });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const ago = (iso: string) => {
  const d = daysBetween(iso, todayIso());
  if (d <= 0) return 'dzisiaj';
  if (d === 1) return 'wczoraj';
  return `${d} dni temu`;
};
