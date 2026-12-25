import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { CATALOG } from '../server/catalog.ts';
import { MUSCLE_IDS } from '../src/data/muscles.ts';
import { akaList, findBy, fold, isExact } from '../src/lib/search.ts';

const dir = mkdtempSync(join(tmpdir(), 'sztanga-'));
process.env.DATA_DIR = dir;
const { closeAll, db, inSpace } = await import('../server/db.ts');
after(() => {
  closeAll();
  rmSync(dir, { recursive: true, force: true });
});

const list = CATALOG.map(([name, , , , aka]) => ({ name, aka }));
const find = (q: string) =>
  list.filter((e) => findBy(e, q) !== null).sort((a, b) => Number(isExact(b, q)) - Number(isExact(a, q))).map((e) => e.name);

test('katalog: nazwy się nie powtarzają, mięśnie istnieją', () => {
  const seen = new Map<string, string>();
  for (const [name, , prim, sec, aka] of CATALOG) {
    assert.ok(prim.length && akaList(aka).length, name);
    assert.ok([...prim, ...sec].every((m) => MUSCLE_IDS.includes(m)), name);
    assert.equal(new Set([...prim, ...sec]).size, prim.length + sec.length, name);
    for (const n of [name, ...akaList(aka)].map(fold)) {
      assert.ok(!seen.has(n), `„${n}”: ${seen.get(n)} i ${name}`);
      seen.set(n, name);
    }
  }
});

test('szukanie po polsku i angielsku', () => {
  for (const [q, name] of [
    ['lat pulldown', 'Ściąganie drążka'], ['Lat Pull-Down', 'Ściąganie drążka'], ['pulldowns', 'Ściąganie drążka'],
    ['bench press', 'Wyciskanie leżąc'], ['deadlift', 'Martwy ciąg'], ['squats', 'Przysiad ze sztangą'],
    ['pullups', 'Podciąganie'], ['push-up', 'Pompki'], ['rdl', 'Rumuński martwy ciąg'], ['ohp', 'Wyciskanie żołnierskie'],
    ['crunch', 'Brzuszki'], ['hip abduction', 'Odwodziciele'], ['sciaganie drazka', 'Ściąganie drążka'], ['martwy', 'Martwy ciąg'],
  ]) assert.equal(find(q)[0], name, q);
  assert.ok(find('skos hantli').includes('Wyciskanie hantli na skosie'));
  assert.ok(!find('row').includes('Wyciskanie wąskim chwytem'));
  assert.deepEqual(find('zzz'), []);
  assert.equal(find('').length, CATALOG.length);
  assert.equal(findBy(list[16], 'lat pull'), 'lat pulldown');
  assert.equal(findBy(list[16], 'ściąganie'), '');
});

test('nowe konto dostaje cały katalog', () => {
  const rows = inSpace(1, () => db().prepare('SELECT name, aka FROM exercises ORDER BY id').all());
  assert.deepEqual(rows.map((r) => ({ ...r })), list);
});

test('stare konto: dochodzą nowe ćwiczenia, własne i zmienione zostają', () => {
  mkdirSync(join(dir, 'users', '2'), { recursive: true });
  const old = new DatabaseSync(join(dir, 'users', '2', 'sztanga.db'));
  old.exec(`CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, prim TEXT NOT NULL,
    sec TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)`);
  const ins = old.prepare('INSERT INTO exercises (name, kind, prim, sec, hidden) VALUES (?, ?, ?, ?, ?)');
  CATALOG.slice(0, 50).forEach(([n, k, p, s], i) => ins.run(i === 16 ? 'Moje ściąganie' : n, k, JSON.stringify(p), JSON.stringify(s), i === 3 ? 1 : 0));
  ins.run('odwodziciele', 'machine', '["glutes"]', '[]', 0); // jest już w katalogu
  ins.run('Biceps na kablach', 'machine', '["biceps"]', '[]', 0); // inna nazwa ćwiczenia z katalogu
  ins.run('Coś własnego', 'machine', '["abs"]', '[]', 0);
  old.close();

  type Ex = { id: number; name: string; aka: string; hidden: number };
  const rows = inSpace(2, () => db().prepare('SELECT * FROM exercises ORDER BY id').all()) as Ex[];
  assert.equal(rows.length, CATALOG.length + 1);
  assert.equal(rows[16].name, 'Moje ściąganie');
  assert.match(rows[16].aka, /lat pulldown/);
  assert.equal(rows[3].hidden, 1);
  assert.match(rows[50].aka, /hip abduction/);
  assert.match(rows[51].aka, /cable curl/);
  assert.equal(rows[52].aka, '');
  assert.equal(rows.filter((r) => fold(r.name) === 'odwodziciele').length, 1);

  // przy następnym otwarciu nie ma już czego dopisywać
  assert.equal(inSpace(2, () => db().prepare('PRAGMA user_version').get())!.user_version, CATALOG.length);
});
