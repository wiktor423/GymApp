import type { Muscle } from '../data/muscles';
import { addDays, toDate, todayIso } from './format.ts';
import type { Entry, Exercise, SetInput, State } from './types';

/** Szacowany maks na jedno powtórzenie (Epley). */
export const e1rm = (s: SetInput) => (s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30));

/** Porównywalna miara serii. Przy masie ciała 75 kg to tylko stała do rankingu, nigdy nie jest pokazywana. */
export function score(s: SetInput, ex: Exercise) {
  if (ex.kind === 'time') return s.reps + s.kg / 1000;
  if (ex.kind === 'bodyweight') return e1rm({ ...s, kg: 75 + s.kg });
  return e1rm(s);
}

export const work = (e: Entry) => e.sets.filter((s) => !s.warmup);

export type Metric = { id: string; name: string; unit: string; of: (sets: SetInput[]) => number; bars?: boolean };

const max = (v: number[]) => (v.length ? Math.max(...v) : 0);

const E1RM: Metric = { id: 'e1rm', name: 'Maks (1RM)', unit: 'kg', of: (s) => max(s.map(e1rm)) };
const TOP: Metric = { id: 'top', name: 'Ciężar', unit: 'kg', of: (s) => max(s.map((x) => x.kg)) };
const VOL: Metric = { id: 'vol', name: 'Objętość', unit: 'kg', bars: true, of: (s) => s.reduce((a, x) => a + x.kg * x.reps, 0) };
const REPS: Metric = { id: 'reps', name: 'Powtórzenia', unit: 'powt.', of: (s) => max(s.map((x) => x.reps)) };
const ADDED: Metric = { id: 'added', name: 'Dociążenie', unit: 'kg', of: (s) => max(s.map((x) => x.kg)) };
const SUM: Metric = { id: 'sum', name: 'Suma', unit: 'powt.', bars: true, of: (s) => s.reduce((a, x) => a + x.reps, 0) };
const SEC: Metric = { id: 'sec', name: 'Czas', unit: 's', of: (s) => max(s.map((x) => x.reps)) };

/** Miary dla ćwiczenia, najważniejsza pierwsza. Przy masie ciała zależy to od tego, czy ostatnio było dociążenie. */
export function metricsFor(ex: Exercise, hist: Entry[]): Metric[] {
  if (ex.kind === 'time') return [SEC];
  if (ex.kind !== 'bodyweight') return [E1RM, TOP, VOL];
  const last = hist[hist.length - 1];
  return last && work(last).some((s) => s.kg > 0) ? [ADDED, REPS, SUM] : [REPS, ADDED, SUM];
}

export type Point = { date: string; value: number };

/** Dni z co najmniej jedną serią roboczą danego ćwiczenia, od najstarszego. */
export const history = (st: State, exId: number) =>
  st.entries.filter((e) => e.exerciseId === exId && work(e).length > 0).sort((a, b) => a.date.localeCompare(b.date));

export const series = (h: Entry[], m: Metric): Point[] => h.map((e) => ({ date: e.date, value: m.of(work(e)) }));

/** Serie, które w chwili wykonania pobiły wszystkie wcześniejsze dni. Pierwszy dzień ćwiczenia się nie liczy. */
export function recordIds(st: Pick<State, 'entries' | 'exercises'>): Set<number> {
  const out = new Set<number>();
  const best = new Map<number, number>();
  const byId = new Map(st.exercises.map((e) => [e.id, e]));
  for (const e of [...st.entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const ex = byId.get(e.exerciseId);
    const w = work(e);
    if (!ex || !w.length) continue;
    const prev = best.get(ex.id);
    const top = w.reduce((a, b) => (score(b, ex) > score(a, ex) ? b : a));
    const val = score(top, ex);
    if (prev !== undefined && val > prev + 1e-6) out.add(top.id);
    if (prev === undefined || val > prev) best.set(ex.id, val);
  }
  return out;
}

export type Load = Partial<Record<Muscle, number>>;

/** Serie robocze na partię: główna liczy się za 1, pomocnicza za 0,5. */
export function muscleLoad(entries: Entry[], exercises: Exercise[]): Load {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const out: Load = {};
  for (const e of entries) {
    const ex = byId.get(e.exerciseId);
    if (!ex) continue;
    const n = work(e).length;
    for (const m of ex.primary) out[m] = (out[m] ?? 0) + n;
    for (const m of ex.secondary) out[m] = (out[m] ?? 0) + n / 2;
  }
  return out;
}

export const scaleLoad = (l: Load, k: number): Load =>
  Object.fromEntries(Object.entries(l).map(([m, v]) => [m, v * k]));

/** Progi kolorów: [2, 3, 4] → poziomy 1–4. */
export const DAY_STEPS = [2.5, 5.5, 9.5];
export const WEEK_STEPS = [5, 10, 15];
export const level = (v: number | undefined, steps: number[]) => (v ? 1 + steps.filter((s) => v >= s).length : 0);

/** Progi siatki rocznej: liczba serii roboczych w ciągu dnia. */
export const DAY_SETS = [6, 12, 18];

export function setsPerDay(entries: Entry[]) {
  const out = new Map<string, number>();
  for (const e of entries) {
    const n = work(e).length;
    if (n) out.set(e.date, (out.get(e.date) ?? 0) + n);
  }
  return out;
}

/** Poniedziałki 53 kolejnych tygodni; ostatni to bieżący tydzień albo ten sprzed `back` lat po 52 tygodnie. */
export function yearWeeks(today: string, back: number) {
  const monday = addDays(today, -((toDate(today).getDay() + 6) % 7) - back * 364);
  return Array.from({ length: 53 }, (_, i) => addDays(monday, (i - 52) * 7));
}

export const RANGES = [
  { id: '30', name: '30 dni', days: 30 },
  { id: '90', name: '3 mies.', days: 90 },
  { id: '180', name: '6 mies.', days: 180 },
  { id: '365', name: 'Rok', days: 365 },
  { id: 'all', name: 'Całość', days: 0 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

export const rangeStart = (id: RangeId) => {
  const d = RANGES.find((r) => r.id === id)!.days;
  return d ? addDays(todayIso(), -d + 1) : '0000-00-00';
};

/** Talerze na jedną stronę gryfu, od największego. */
export function platesFor(kg: number, bar: number, plates: number[]) {
  let left = Math.round(((kg - bar) / 2) * 1000);
  const out: number[] = [];
  for (const p of [...plates].sort((a, b) => b - a)) {
    const g = Math.round(p * 1000);
    while (g > 0 && left >= g && out.length < 12) {
      out.push(p);
      left -= g;
    }
  }
  return { plates: out, rest: (left / 1000) * 2 };
}

export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Równe wartości osi obejmujące zakres danych. */
export function ticks(lo: number, hi: number, count: number) {
  if (hi === lo) {
    lo -= Math.max(1, Math.abs(lo) * 0.05);
    hi += Math.max(1, Math.abs(hi) * 0.05);
  }
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  const start = Math.floor(lo / step + 1e-9);
  const end = Math.ceil(hi / step - 1e-9);
  for (let i = start; i <= end; i++) out.push(Math.round(i * step * 1000) / 1000);
  return out;
}

/** Podpisy osi czasu: pierwsze dni miesięcy, a przy krótkim zakresie zwykłe daty. */
export function timeTicks(from: string, to: string, maxCount: number) {
  const months: string[] = [];
  const d = new Date(`${from.slice(0, 7)}-01T12:00:00`);
  const pad = (n: number) => String(n).padStart(2, '0');
  for (;;) {
    const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
    if (iso > to) break;
    if (iso >= from) months.push(iso);
    d.setMonth(d.getMonth() + 1);
  }
  if (months.length >= 3) {
    const every = Math.ceil(months.length / maxCount);
    return { kind: 'month' as const, at: months.filter((_, i) => i % every === 0) };
  }
  const span = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));
  const n = Math.min(maxCount - 1, span, 4);
  return { kind: 'day' as const, at: Array.from({ length: n + 1 }, (_, i) => addDays(from, Math.round((span * i) / n))) };
}
