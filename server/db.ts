import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { akaList, fold } from '../src/lib/search.ts';
import { CATALOG } from './catalog.ts';

export const DATA_DIR = process.env.DATA_DIR ?? './data';
mkdirSync(DATA_DIR, { recursive: true });

// Każde konto ma własną bazę i własny katalog zdjęć: data/users/<id>/.
// Zapytania nie znają identyfikatora konta, więc nie da się nim pomylić.
type Space = { db: DatabaseSync; photos: string };
const spaces = new Map<number, Space>();
const current = new AsyncLocalStorage<Space>();
const userDir = (userId: number) => join(DATA_DIR, 'users', String(userId));

function openSpace(userId: number): Space {
  const known = spaces.get(userId);
  if (known) return known;
  const photos = join(userDir(userId), 'photos');
  mkdirSync(photos, { recursive: true });
  const conn = new DatabaseSync(join(userDir(userId), 'sztanga.db'));
  conn.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS exercises (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      prim TEXT NOT NULL,
      sec TEXT NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      aka TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY,
      date TEXT NOT NULL,
      exercise_id INTEGER NOT NULL REFERENCES exercises(id),
      position REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      UNIQUE (date, exercise_id)
    );
    CREATE TABLE IF NOT EXISTS sets (
      id INTEGER PRIMARY KEY,
      entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
      position REAL NOT NULL,
      kg REAL NOT NULL,
      reps INTEGER NOT NULL,
      warmup INTEGER NOT NULL DEFAULT 0,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sets_entry ON sets(entry_id);
    CREATE TABLE IF NOT EXISTS weights (date TEXT PRIMARY KEY, kg REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY,
      date TEXT NOT NULL,
      file TEXT NOT NULL,
      w INTEGER NOT NULL,
      h INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  tx(() => fillCatalog(conn), conn);
  const space = { db: conn, photos };
  spaces.set(userId, space);
  return space;
}

/** Dopisuje ćwiczenia, których konto jeszcze nie dostało. user_version pamięta, ile pozycji katalogu już ma. */
function fillCatalog(conn: DatabaseSync) {
  let { user_version: seen } = conn.prepare('PRAGMA user_version').get() as { user_version: number };
  const own = conn.prepare('SELECT id, name FROM exercises').all() as { id: number; name: string }[];
  // konto sprzed wyszukiwania po innych nazwach: 50 pierwszych ćwiczeń ma id 1–50
  const old = !seen && own.length > 0;
  if (old) conn.exec("ALTER TABLE exercises ADD COLUMN aka TEXT NOT NULL DEFAULT ''");
  const setAka = conn.prepare('UPDATE exercises SET aka = ? WHERE id = ?');
  if (old) {
    seen = 50;
    CATALOG.slice(0, seen).forEach((r, i) => setAka.run(r[4], i + 1));
  }
  const ins = conn.prepare('INSERT INTO exercises (name, kind, prim, sec, aka) VALUES (?, ?, ?, ?, ?)');
  for (const [name, kind, prim, sec, aka] of CATALOG.slice(seen)) {
    // ktoś mógł już dodać to ćwiczenie sam; wtedy zostaje jego wersja
    const names = [name, ...akaList(aka)].map(fold);
    const same = own.filter((e) => names.includes(fold(e.name)));
    if (same.length) same.forEach((e) => setAka.run(aka, e.id));
    else ins.run(name, kind, JSON.stringify(prim), JSON.stringify(sec), aka);
  }
  if (seen < CATALOG.length) conn.exec(`PRAGMA user_version = ${CATALOG.length}`);
}

/** Wykonuje fn w przestrzeni danego konta. Poza nią db() i photoDir() rzucają błąd. */
export const inSpace = <T>(userId: number, fn: () => T): T => current.run(openSpace(userId), fn);

const here = () => {
  const s = current.getStore();
  if (!s) throw new Error('Brak kontekstu konta');
  return s;
};
export const db = () => here().db;
export const photoDir = () => here().photos;

export function tx<T>(fn: () => T, conn = db()): T {
  conn.exec('BEGIN');
  try {
    const out = fn();
    conn.exec('COMMIT');
    return out;
  } catch (e) {
    conn.exec('ROLLBACK');
    throw e;
  }
}

/** Dane z wersji bez kont (data/sztanga.db, data/photos) przechodzą na pierwsze konto. */
export function adoptLegacy(userId: number) {
  if (!existsSync(join(DATA_DIR, 'sztanga.db'))) return;
  mkdirSync(userDir(userId), { recursive: true });
  for (const f of ['photos', 'sztanga.db-wal', 'sztanga.db-shm', 'sztanga.db']) {
    if (existsSync(join(DATA_DIR, f))) renameSync(join(DATA_DIR, f), join(userDir(userId), f));
  }
}

export async function dropSpace(userId: number) {
  spaces.get(userId)?.db.close();
  spaces.delete(userId);
  await rm(userDir(userId), { recursive: true, force: true });
}

export const closeAll = () => spaces.forEach((s) => s.db.close());
