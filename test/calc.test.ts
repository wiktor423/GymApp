import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY_SETS, e1rm, level, platesFor, setsPerDay, yearWeeks } from '../src/lib/calc.ts';
import { FEMALE } from '../src/data/bodyFemale.ts';
import { MALE } from '../src/data/bodyPaths.ts';
import { addDays, ageOn } from '../src/lib/format.ts';
import type { Entry } from '../src/lib/types.ts';

const entry = (date: string, work: number, warmup = 0): Entry => ({
  id: 1, date, exerciseId: 1, position: 1, note: '',
  sets: Array.from({ length: work + warmup }, (_, i) => ({ id: i, kg: 50, reps: 5, warmup: i >= work, at: 0, position: i })),
});

test('maks na jedno powtórzenie', () => {
  assert.equal(e1rm({ kg: 100, reps: 1, warmup: false }), 100);
  assert.equal(e1rm({ kg: 90, reps: 10, warmup: false }), 120);
});

test('talerze na stronę', () => {
  assert.deepEqual(platesFor(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25]), { plates: [25, 15], rest: 0 });
  assert.equal(platesFor(21, 20, [1.25]).rest, 1);
});

test('serie dziennie: sumuje ćwiczenia, pomija rozgrzewkę i puste dni', () => {
  const m = setsPerDay([entry('2026-03-02', 3, 2), entry('2026-03-02', 4), entry('2026-03-03', 0, 1), entry('2026-03-04', 0)]);
  assert.deepEqual([...m], [['2026-03-02', 7]]);
});

test('odcień zależy od liczby serii', () => {
  assert.deepEqual([0, 1, 5, 6, 11, 12, 17, 18, 40].map((n) => level(n, DAY_SETS)), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('siatka roku: 53 poniedziałki, ostatni tydzień zawiera dzisiaj', () => {
  // niedziela, poniedziałek, przestępny luty, okolice zmiany czasu
  for (const today of ['2026-12-27', '2026-12-28', '2028-02-29', '2026-03-29', '2026-10-25']) {
    const w = yearWeeks(today, 0);
    assert.equal(w.length, 53);
    assert.ok(w[52] <= today && today <= addDays(w[52], 6), today);
    w.forEach((d, i) => {
      assert.equal(new Date(`${d}T12:00:00`).getDay(), 1, d);
      if (i) assert.equal(d, addDays(w[i - 1], 7));
    });
    assert.equal(yearWeeks(today, 1)[52], w[0]);
  }
});

test('wiek zmienia się w dniu urodzin', () => {
  assert.deepEqual(['2026-05-16', '2026-05-17', '2026-12-27'].map((d) => ageOn('1994-05-17', d)), [31, 32, 32]);
});

test('obie sylwetki mają te same partie i proporcje', () => {
  for (const side of ['front', 'back'] as const) {
    const [f, m] = [FEMALE[side], MALE[side]];
    assert.deepEqual(Object.keys(f.muscles).sort(), Object.keys(m.muscles).sort());
    const ratio = (box: string) => Number(box.split(' ')[2]) / Number(box.split(' ')[3]);
    assert.ok(Math.abs(ratio(f.box) - ratio(m.box)) < 0.001);
  }
});
