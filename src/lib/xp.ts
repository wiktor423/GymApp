import { MUSCLE_IDS, type Muscle } from '../data/muscles.ts';
import { muscleLoad, recordIds, scaleLoad, score, work, type Load } from './calc.ts';
import { addDays, cap, monthName, num, toDate } from './format.ts';
import type { Entry, Exercise, Kind, SetInput, State } from './types';

// Punkty wynikają wprost z zapisanych treningów i nigdzie nie są przechowywane:
// poprawienie albo usunięcie serii od razu poprawia też wynik.

type Data = Pick<State, 'entries' | 'exercises'>;

export const DAY_XP = 20;
export const RECORD_XP = 10;

export type Gain = { key: string; date: string; text: string; xp: number };
export type Goal = { id: string; name: string; unit: string; goal: number; value: number; xp: number };
/** Kolejne progi jednej umiejętności. `done`: ile progów już padło. */
export type Ladder = { id: string; name: string; unit: string; value: number; done: number; steps: [at: number, xp: number][] };
export type Level = { level: number; xp: number; from: number; to: number };

// --- poziomy: do poziomu 2 potrzeba 100 XP, do każdego następnego o 100 więcej

const floorOf = (level: number) => 50 * level * (level - 1);
export function levelOf(xp: number): Level {
  let level = 1;
  while (floorOf(level + 1) <= xp) level++;
  return { level, xp, from: floorOf(level), to: floorOf(level + 1) };
}

// --- wyzwania ----------------------------------------------------------------

const monday = (iso: string) => addDays(iso, -((toDate(iso).getDay() + 6) % 7));

type Period = { key: string; days: number; records: number; focus: number; muscles: Set<Muscle> };
const period = (key: string): Period => ({ key, days: 0, records: 0, focus: 0, muscles: new Set() });

/** Partia miesiąca: styczeń i lipiec to nogi, luty i sierpień plecy itd. */
const FOCUS: [name: string, goal: number, muscles: Muscle[]][] = [
  ['Miesiąc nóg', 50, ['quads', 'hamstrings', 'glutes', 'adductors', 'calves']],
  ['Miesiąc pleców', 50, ['lats', 'upperBack', 'traps', 'lowerBack']],
  ['Miesiąc klatki', 35, ['chest']],
  ['Miesiąc brzucha', 30, ['abs', 'obliques']],
  ['Miesiąc barków', 35, ['delts', 'rearDelts']],
  ['Miesiąc ramion', 40, ['biceps', 'triceps', 'forearms']],
];
const focusOf = (month: string) => FOCUS[(Number(month.slice(5, 7)) - 1) % FOCUS.length];

const weekGoals = (p: Period): Goal[] => [
  { id: 'week', name: '3 treningi w tygodniu', unit: 'treningi', goal: 3, value: p.days, xp: 50 },
];
const monthGoals = (p: Period): Goal[] => {
  const [name, goal] = focusOf(p.key);
  return [
    { id: 'days', name: '12 treningów', unit: 'treningów', goal: 12, value: p.days, xp: 150 },
    { id: 'focus', name, unit: 'serii', goal, value: p.focus, xp: 100 },
    { id: 'records', name: '5 rekordów', unit: 'rekordów', goal: 5, value: p.records, xp: 100 },
    { id: 'body', name: 'Każda partia', unit: 'partii', goal: MUSCLE_IDS.length, value: p.muscles.size, xp: 100 },
  ];
};

/** Numery ćwiczeń z katalogu: pierwszych 50 ma na każdym koncie te same id. */
type Lift = { id: string; name: string; unit: string; ex: number[]; kind: Kind; of: (s: SetInput) => number; steps: [number, number][] };
const same = (...v: number[]) => v.map((x): [number, number] => [x, x]);
export const LIFTS: Lift[] = [
  { id: 'bench', name: 'Wyciskanie leżąc', unit: 'kg', ex: [1], kind: 'barbell', of: (s) => s.kg, steps: same(40, 60, 80, 100, 120, 140, 160, 180, 200) },
  { id: 'squat', name: 'Przysiad', unit: 'kg', ex: [2], kind: 'barbell', of: (s) => s.kg, steps: same(40, 60, 80, 100, 120, 140, 160, 180, 200, 220) },
  { id: 'deadlift', name: 'Martwy ciąg', unit: 'kg', ex: [3, 34], kind: 'barbell', of: (s) => s.kg, steps: same(60, 80, 100, 120, 140, 160, 180, 200, 220, 250) },
  { id: 'press', name: 'Wyciskanie żołnierskie', unit: 'kg', ex: [4], kind: 'barbell', of: (s) => s.kg, steps: same(20, 30, 40, 50, 60, 70, 80, 90, 100) },
  { id: 'pullup', name: 'Podciąganie', unit: 'powt.', ex: [5, 16], kind: 'bodyweight', of: (s) => s.reps, steps: [[1, 10], [5, 50], [10, 100], [15, 150], [20, 200], [25, 250]] },
  { id: 'pushup', name: 'Pompki', unit: 'powt.', ex: [15], kind: 'bodyweight', of: (s) => s.reps, steps: same(10, 20, 30, 40, 50, 75, 100) },
  { id: 'plank', name: 'Deska', unit: 's', ex: [49], kind: 'time', of: (s) => s.reps, steps: [[60, 50], [120, 100], [180, 150], [240, 200], [300, 250]] },
];

const ladders = (): Ladder[] => [
  ...LIFTS.map(({ id, name, unit, steps }) => ({ id, name, unit, steps, value: 0, done: 0 })),
  { id: 'days', name: 'Wszystkie treningi', unit: '', value: 0, done: 0, steps: [[10, 50], [25, 100], [50, 150], [100, 300], [200, 500], [300, 600], [500, 1000]] },
  { id: 'tons', name: 'Podniesione razem', unit: 't', value: 0, done: 0, steps: [[10, 50], [50, 100], [100, 150], [250, 250], [500, 400], [1000, 600]] },
  { id: 'streak', name: 'Tygodnie z rzędu po 2 treningi', unit: 'tyg.', value: 0, done: 0, steps: [[4, 100], [8, 150], [12, 200], [26, 400], [52, 1000]] },
];

export type Game = Level & { gains: Gain[]; week: Goal[]; month: Goal[]; ladders: Ladder[] };

const byDay = (st: Data, today: string) => {
  const days = new Map<string, Entry[]>();
  for (const e of st.entries) if (e.date <= today && work(e).length) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  return [...days].sort(([a], [b]) => a.localeCompare(b));
};

export function game(st: Data, today: string): Game {
  const exById = new Map(st.exercises.map((e) => [e.id, e]));
  const records = recordIds(st);
  const gains: Gain[] = [];
  const got = new Set<string>();
  const give = (key: string, date: string, text: string, xp: number) => {
    if (got.has(key)) return;
    got.add(key);
    gains.push({ key, date, text, xp });
  };

  const list = ladders();
  const ladder = Object.fromEntries(list.map((l) => [l.id, l]));
  let week = period('');
  let month = period('');
  let goodWeek = '';
  let streak = 0;

  for (const [date, entries] of byDay(st, today)) {
    if (week.key !== monday(date)) week = period(monday(date));
    if (month.key !== date.slice(0, 7)) month = period(date.slice(0, 7));
    week.days++;
    month.days++;
    ladder.days.value++;
    give(`day:${date}`, date, 'Trening', DAY_XP);
    if (week.days === 2) {
      streak = goodWeek === addDays(week.key, -7) ? streak + 1 : 1;
      goodWeek = week.key;
      ladder.streak.value = streak;
    }

    for (const e of entries) {
      const ex = exById.get(e.exerciseId);
      if (!ex) continue;
      const sets = work(e);
      if (sets.some((s) => records.has(s.id))) {
        month.records++;
        give(`record:${date}:${ex.id}`, date, `Rekord: ${ex.name}`, RECORD_XP);
      }
      if (ex.primary.some((m) => focusOf(month.key)[2].includes(m))) month.focus += sets.length;
      for (const m of [...ex.primary, ...ex.secondary]) month.muscles.add(m);
      ladder.tons.value += sets.reduce((a, s) => a + s.kg * s.reps, 0) / 1000;
      for (const l of LIFTS) {
        if (l.ex.includes(ex.id) && l.kind === ex.kind) ladder[l.id].value = Math.max(ladder[l.id].value, ...sets.map(l.of));
      }
    }

    for (const g of weekGoals(week)) if (g.value >= g.goal) give(`${g.id}:${week.key}`, date, g.name, g.xp);
    for (const g of monthGoals(month)) {
      if (g.value >= g.goal) give(`${g.id}:${month.key}`, date, `${cap(monthName(date))}: ${g.name.toLowerCase()}`, g.xp);
    }
    for (const l of list) {
      while (l.done < l.steps.length && l.value >= l.steps[l.done][0] - 1e-9) {
        const [at, xp] = l.steps[l.done++];
        give(`${l.id}:${at}`, date, `${l.name}: ${num(at, 0)}${l.unit && ` ${l.unit}`}`, xp);
      }
    }
  }

  // Seria trwa, dopóki nie minie tydzień bez dwóch treningów.
  const thisWeek = monday(today);
  if (goodWeek !== thisWeek && goodWeek !== addDays(thisWeek, -7)) ladder.streak.value = 0;

  return {
    ...levelOf(gains.reduce((a, g) => a + g.xp, 0)),
    gains: gains.reverse(),
    week: weekGoals(week.key === thisWeek ? week : period(thisWeek)),
    month: monthGoals(month.key === today.slice(0, 7) ? month : period(today.slice(0, 7))),
    ladders: list,
  };
}

// --- profil dla znajomych: same podsumowania, bez pojedynczych treningów ------

export type Best = { name: string; kind: Kind; kg: number; reps: number; date: string };
export type Profile = Level & {
  trainings: number;
  sets: number;
  kg: number;
  streak: number;
  load: Load;
  weeks: [monday: string, trainings: number][];
  best: Best[];
  records: Best[];
  ladders: Ladder[];
};

export const SPAN = 28;
export const recentDays = (st: Data, today: string) => byDay(st, today).filter(([d]) => d > addDays(today, -SPAN));

export function profile(st: Data, today: string): Profile {
  const exById = new Map(st.exercises.map((e) => [e.id, e]));
  const { level, xp, from, to, ladders: list } = game(st, today);
  const days = byDay(st, today);
  const recent = recentDays(st, today).flatMap(([, e]) => e);
  const sets = recent.flatMap(work);

  const perWeek = new Map<string, number>();
  for (const [d] of days) perWeek.set(monday(d), (perWeek.get(monday(d)) ?? 0) + 1);
  const weeks = Array.from({ length: 12 }, (_, i): [string, number] => {
    const w = addDays(monday(today), (i - 11) * 7);
    return [w, perWeek.get(w) ?? 0];
  });

  const row = (ex: Exercise, s: SetInput, date: string): Best => ({ name: ex.name, kind: ex.kind, kg: s.kg, reps: s.reps, date });
  const recordSet = recordIds(st);
  const records: Best[] = [];
  const top = new Map<number, { n: number; row: Best; score: number }>();
  for (const [date, entries] of days) {
    for (const e of entries) {
      const ex = exById.get(e.exerciseId);
      if (!ex) continue;
      const s = work(e).reduce((a, b) => (score(b, ex) > score(a, ex) ? b : a));
      if (recordSet.has(s.id)) records.push(row(ex, s, date));
      const t = top.get(ex.id);
      const value = score(s, ex);
      if (!t) top.set(ex.id, { n: 1, row: row(ex, s, date), score: value });
      else {
        t.n++;
        if (value > t.score) Object.assign(t, { row: row(ex, s, date), score: value });
      }
    }
  }

  return {
    level, xp, from, to,
    trainings: recentDays(st, today).length,
    sets: sets.length,
    kg: Math.round(sets.reduce((a, s) => a + s.kg * s.reps, 0)),
    streak: list.find((l) => l.id === 'streak')!.value,
    load: scaleLoad(muscleLoad(recent, st.exercises), 7 / SPAN),
    weeks,
    best: [...top.values()].sort((a, b) => b.n - a.n || b.row.date.localeCompare(a.row.date)).slice(0, 8).map((t) => t.row),
    records: records.reverse().slice(0, 8),
    ladders: list,
  };
}
