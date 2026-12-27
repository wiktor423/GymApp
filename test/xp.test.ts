import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG } from '../server/catalog.ts';
import { addDays } from '../src/lib/format.ts';
import type { Entry, Exercise } from '../src/lib/types.ts';
import { game, levelOf, LIFTS, profile } from '../src/lib/xp.ts';

const exercises: Exercise[] = CATALOG.map(([name, kind, primary, secondary, aka], i) => ({ id: i + 1, name, kind, primary, secondary, aka, hidden: false }));
let id = 0;
const entry = (date: string, exerciseId: number, sets: [kg: number, reps: number, warmup?: boolean][]): Entry => ({
  id: ++id, date, exerciseId, position: id, note: 'tajne',
  sets: sets.map(([kg, reps, warmup = false], i) => ({ id: ++id, kg, reps, warmup, at: 0, position: i })),
});
const run = (entries: Entry[], today = '2026-12-27') => game({ entries, exercises }, today);
const got = (g: ReturnType<typeof game>, key: string) => g.gains.find((x) => x.key === key)?.xp;
const ladder = (g: ReturnType<typeof game>, k: string) => g.ladders.find((l) => l.id === k)!;

test('poziomy', () => {
  assert.deepEqual(levelOf(0), { level: 1, xp: 0, from: 0, to: 100 });
  assert.equal(levelOf(99).level, 1);
  assert.deepEqual(levelOf(100), { level: 2, xp: 100, from: 100, to: 300 });
  assert.equal(levelOf(300).level, 3);
  assert.equal(levelOf(19_000).level, 20);
});

test('progi wskazują właściwe ćwiczenia z katalogu i rosną', () => {
  const names = Object.fromEntries(LIFTS.map((l) => [l.id, l.ex.map((n) => CATALOG[n - 1][0])]));
  assert.deepEqual(names, {
    bench: ['Wyciskanie leżąc'], squat: ['Przysiad ze sztangą'], deadlift: ['Martwy ciąg', 'Martwy ciąg sumo'],
    press: ['Wyciskanie żołnierskie'], pullup: ['Podciąganie', 'Podciąganie podchwytem'], pushup: ['Pompki'], plank: ['Deska'],
  });
  for (const l of LIFTS) {
    assert.ok(l.ex.every((n) => n <= 50 && CATALOG[n - 1][1] === l.kind), l.id);
    l.steps.forEach(([at], i) => assert.ok(!i || at > l.steps[i - 1][0], l.id));
  }
  for (const l of run([]).ladders) l.steps.forEach(([at], i) => assert.ok(!i || at > l.steps[i - 1][0], l.id));
});

test('puste konto', () => {
  const g = run([]);
  assert.deepEqual([g.xp, g.level, g.gains.length], [0, 1, 0]);
  assert.equal(g.month.length, 4);
  assert.deepEqual(profile({ entries: [], exercises }, '2026-12-27').best, []);
});

test('100 kg na klatę daje +100 XP, rozgrzewka i przyszłość nie dają nic', () => {
  const before = run([entry('2026-12-01', 1, [[95, 5]])]);
  assert.equal(got(before, 'bench:80'), 80);
  assert.equal(got(before, 'bench:100'), undefined);
  assert.equal(ladder(before, 'bench').done, 3);
  assert.equal(got(run([entry('2026-12-01', 1, [[100, 1]])]), 'bench:100'), 100);
  assert.equal(run([entry('2026-12-01', 1, [[100, 1, true]])]).xp, 0);
  assert.equal(run([entry('2026-12-28', 1, [[100, 1]])]).xp, 0);
  // inne ćwiczenie z tym samym ciężarem to nie wyciskanie leżąc
  assert.equal(ladder(run([entry('2026-12-01', 7, [[100, 1]])]), 'bench').value, 0);
});

test('suma XP zgadza się z listą, a kolejność wpisów nic nie zmienia', () => {
  const e = [entry('2026-12-01', 1, [[60, 5]]), entry('2026-12-03', 1, [[62.5, 5]]), entry('2026-12-03', 2, [[80, 5]])];
  const g = run(e);
  // 2 treningi, 1 rekord, klata 40+60, przysiad 40+60+80
  assert.equal(g.xp, 2 * 20 + 10 + 100 + 180 );
  assert.equal(g.xp, g.gains.reduce((a, x) => a + x.xp, 0));
  assert.equal(run([...e].reverse()).xp, g.xp);
  assert.equal(new Set(g.gains.map((x) => x.key)).size, g.gains.length);
});

test('wyzwanie tygodnia: poniedziałek–niedziela, raz na tydzień', () => {
  const mon = '2026-12-21';
  const d = (n: number) => entry(addDays(mon, n), 5, [[0, 3]]);
  assert.equal(got(run([d(0), d(3)]), `week:${mon}`), undefined);
  const g = run([d(0), d(3), d(6), d(5)]);
  assert.equal(got(g, `week:${mon}`), 50);
  assert.equal(g.week[0].value, 4);
  // niedziela i dwa dni następnego tygodnia to nie jest jeden tydzień
  assert.equal(got(run([d(-1), d(0), d(1)]), `week:${mon}`), undefined);
  assert.equal(run([d(-1)]).week[0].value, 0);
});

test('wyzwania miesiąca zerują się pierwszego', () => {
  const nov = Array.from({ length: 12 }, (_, i) => entry(addDays('2026-11-05', i * 2), 26, [[30, 10], [30, 10], [30, 10], [30, 10]]));
  const g = run(nov);
  assert.equal(got(g, 'days:2026-11'), 150);
  assert.equal(got(g, 'focus:2026-11'), undefined); // listopad to barki, a to biceps
  assert.deepEqual(g.month.map((m) => m.value), [0, 0, 0, 0]);
  const dec = run(nov.map((e) => ({ ...e, date: e.date.replace('-11-', '-12-') })), '2026-12-31');
  assert.equal(got(dec, 'focus:2026-12'), 100);
  assert.equal(dec.month[0].value, 12);
});

test('tygodnie z rzędu', () => {
  const week = (n: number) => [0, 2].map((k) => entry(addDays('2026-11-30', n * 7 + k), 5, [[0, 3]]));
  const four = [0, 1, 2, 3].flatMap(week); // do tygodnia 21–27 grudnia
  assert.equal(got(run(four), 'streak:4'), 100);
  assert.equal(ladder(run(four), 'streak').value, 4);
  assert.equal(ladder(run(four, '2027-01-03'), 'streak').value, 4); // bieżący tydzień jeszcze trwa
  const late = run(four, '2027-01-04');
  assert.equal(ladder(late, 'streak').value, 0);
  assert.equal(ladder(late, 'streak').done, 1); // zdobyty próg zostaje
  assert.equal(ladder(run([0, 1, 3].flatMap(week)), 'streak').value, 1);
});

test('profil: tylko podsumowanie', () => {
  const p = profile({ entries: [entry('2026-11-01', 1, [[60, 5]]), entry('2026-12-10', 1, [[70, 5], [65, 8]])], exercises }, '2026-12-27');
  assert.deepEqual([p.trainings, p.sets, p.kg], [1, 2, 870]);
  assert.equal(p.weeks.length, 12);
  assert.equal(p.weeks[11][0], '2026-12-21');
  assert.deepEqual(p.best, [{ name: 'Wyciskanie leżąc', kind: 'barbell', kg: 65, reps: 8, date: '2026-12-10' }]);
  assert.equal(p.records.length, 1);
  assert.ok(!JSON.stringify(p).includes('tajne'));
});
