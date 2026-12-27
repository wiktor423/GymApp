import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { randomUUID } from 'node:crypto';
import { readFile, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { MUSCLE_IDS } from '../src/data/muscles.ts';
import { accounts } from './accounts.ts';
import { auth, session, type Env } from './auth.ts';
import { closeAll, DATA_DIR, db, inSpace, photoDir, tx } from './db.ts';
import { friends } from './friends.ts';

type Row = Record<string, any>;
const KINDS = ['barbell', 'dumbbell', 'machine', 'bodyweight', 'time'];

const bad = (message: string) => new HTTPException(400, { message });
const notFound = () => new HTTPException(404, { message: 'Nie znaleziono' });

// --- walidacja ---------------------------------------------------------------

const vDate = (v: unknown) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad('Zła data');
  return v;
};
const vNum = (v: unknown, min: number, max: number, what: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw bad(`${what}: zła wartość`);
  return v;
};
const vText = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const vSet = (s: Row) => ({
  kg: Math.round(vNum(s.kg, 0, 1000, 'Ciężar') * 100) / 100,
  reps: Math.round(vNum(s.reps, 1, 3600, 'Powtórzenia')),
  warmup: s.warmup ? 1 : 0,
  at: typeof s.at === 'number' ? s.at : Date.now(),
});
const vMuscles = (v: unknown) =>
  JSON.stringify(Array.isArray(v) ? MUSCLE_IDS.filter((m) => v.includes(m)) : []);
const vExercise = (b: Row) => {
  const name = vText(b.name, 60);
  if (!name) throw bad('Podaj nazwę');
  if (!KINDS.includes(b.kind)) throw bad('Zły rodzaj');
  if (vMuscles(b.primary) === '[]') throw bad('Zaznacz mięsień');
  return [name, b.kind as string, vMuscles(b.primary), vMuscles(b.secondary)] as const;
};

// --- odczyt ------------------------------------------------------------------

const toExercise = (r: Row) => ({
  id: r.id, name: r.name, aka: r.aka, kind: r.kind, hidden: !!r.hidden,
  primary: JSON.parse(r.prim), secondary: JSON.parse(r.sec),
});
const toSet = (r: Row) => ({ id: r.id, kg: r.kg, reps: r.reps, warmup: !!r.warmup, at: r.at, position: r.position });
const toEntry = (r: Row, sets: Row[]) => ({
  id: r.id, date: r.date, exerciseId: r.exercise_id, position: r.position, note: r.note, sets: sets.map(toSet),
});

const one = (table: string, id: number | bigint) => {
  const r = db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw notFound();
  return r;
};
const entry = (id: number | bigint) =>
  toEntry(one('entries', id), db().prepare('SELECT * FROM sets WHERE entry_id = ? ORDER BY position, id').all(id) as Row[]);

function trainings() {
  const byEntry = new Map<number, Row[]>();
  for (const s of db().prepare('SELECT * FROM sets ORDER BY position, id').all() as Row[]) {
    const list = byEntry.get(s.entry_id);
    if (list) list.push(s);
    else byEntry.set(s.entry_id, [s]);
  }
  return {
    exercises: (db().prepare('SELECT * FROM exercises ORDER BY id').all() as Row[]).map(toExercise),
    entries: (db().prepare('SELECT * FROM entries ORDER BY date, position, id').all() as Row[])
      .map((e) => toEntry(e, byEntry.get(e.id) ?? [])),
  };
}

function snapshot() {
  return {
    ...trainings(),
    weights: db().prepare('SELECT date, kg FROM weights ORDER BY date').all(),
    photos: db().prepare('SELECT * FROM photos ORDER BY date, id').all(),
    settings: Object.fromEntries(
      (db().prepare('SELECT * FROM settings').all() as Row[]).map((r) => [r.key, JSON.parse(r.value)]),
    ),
  };
}

// --- API ---------------------------------------------------------------------

const app = new Hono<Env>();

app.use(secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:'],
    fontSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  referrerPolicy: 'no-referrer',
}));

app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status);
  console.error(e);
  return c.json({ error: 'Błąd serwera' }, 500);
});

// Obca strona otwarta w tej samej przeglądarce nie może zapisywać ani kasować danych.
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('origin');
  if (c.req.method !== 'GET' && origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* np. "null" */ }
    if (host !== c.req.header('host') && process.env.NODE_ENV === 'production') {
      throw new HTTPException(403, { message: 'Obce źródło' });
    }
  }
  await next();
});

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', auth);

// Wszystko poniżej wymaga zalogowania i działa wyłącznie w przestrzeni tego konta.
for (const path of ['/api/*', '/photos/*']) {
  app.use(path, async (c, next) => {
    const user = session(c);
    if (!user) throw new HTTPException(401, { message: 'Zaloguj się' });
    c.set('user', user);
    await inSpace(user.id, next);
  });
}
const small = bodyLimit({ maxSize: 200_000, onError: () => { throw bad('Za dużo danych'); } });
app.use('/api/*', (c, next) => (c.req.path === '/api/photos' ? next() : small(c, next)));

const body = async (c: { req: { json: () => Promise<any> } }): Promise<Row> => {
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object') throw bad('Złe dane');
  return b;
};
const id = (c: { req: { param: (k: 'id') => string | undefined } }) => {
  const n = Number(c.req.param('id'));
  if (!Number.isInteger(n)) throw notFound();
  return n;
};

app.get('/api/state', (c) => c.json(snapshot()));
app.route('/api/friends', friends(trainings));

app.post('/api/entries', async (c) => {
  const b = await body(c);
  const date = vDate(b.date);
  const ex = one('exercises', vNum(b.exerciseId, 1, 1e9, 'Ćwiczenie'));
  const sets = (Array.isArray(b.sets) ? b.sets : []).map(vSet);
  const dup = db().prepare('SELECT id FROM entries WHERE date = ? AND exercise_id = ?').get(date, ex.id) as Row | undefined;
  if (dup) return c.json(entry(dup.id));
  const newId = tx(() => {
    const max = db().prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM entries WHERE date = ?').get(date) as Row;
    const pos = typeof b.position === 'number' ? b.position : max.p;
    const r = db().prepare('INSERT INTO entries (date, exercise_id, position, note) VALUES (?, ?, ?, ?)')
      .run(date, ex.id, pos, vText(b.note, 500));
    const ins = db().prepare('INSERT INTO sets (entry_id, position, kg, reps, warmup, at) VALUES (?, ?, ?, ?, ?, ?)');
    sets.forEach((s, i) => ins.run(r.lastInsertRowid, i + 1, s.kg, s.reps, s.warmup, s.at));
    return r.lastInsertRowid;
  });
  return c.json(entry(newId));
});

app.patch('/api/entries/:id', async (c) => {
  const e = one('entries', id(c));
  const b = await body(c);
  db().prepare('UPDATE entries SET note = ?, position = ? WHERE id = ?').run(
    'note' in b ? vText(b.note, 500) : e.note,
    'position' in b ? vNum(b.position, -1e6, 1e6, 'Pozycja') : e.position,
    e.id,
  );
  return c.json(entry(e.id));
});

app.delete('/api/entries/:id', (c) => {
  db().prepare('DELETE FROM entries WHERE id = ?').run(id(c));
  return c.json({ ok: true });
});

app.post('/api/entries/:id/sets', async (c) => {
  const e = one('entries', id(c));
  const b = await body(c);
  const s = vSet(b);
  const max = db().prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM sets WHERE entry_id = ?').get(e.id) as Row;
  db().prepare('INSERT INTO sets (entry_id, position, kg, reps, warmup, at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(e.id, typeof b.position === 'number' ? b.position : max.p, s.kg, s.reps, s.warmup, s.at);
  return c.json(entry(e.id));
});

app.patch('/api/sets/:id', async (c) => {
  const old = one('sets', id(c));
  const s = vSet({ ...old, ...(await body(c)), at: old.at });
  db().prepare('UPDATE sets SET kg = ?, reps = ?, warmup = ? WHERE id = ?').run(s.kg, s.reps, s.warmup, old.id);
  return c.json(entry(old.entry_id));
});

app.delete('/api/sets/:id', (c) => {
  const s = one('sets', id(c));
  db().prepare('DELETE FROM sets WHERE id = ?').run(s.id);
  return c.json(entry(s.entry_id));
});

app.post('/api/exercises', async (c) => {
  const v = vExercise(await body(c));
  const r = db().prepare('INSERT INTO exercises (name, kind, prim, sec) VALUES (?, ?, ?, ?)').run(...v);
  return c.json(toExercise(one('exercises', r.lastInsertRowid)));
});

app.put('/api/exercises/:id', async (c) => {
  const ex = one('exercises', id(c));
  const b = await body(c);
  db().prepare('UPDATE exercises SET name = ?, kind = ?, prim = ?, sec = ?, hidden = ? WHERE id = ?')
    .run(...vExercise(b), b.hidden ? 1 : 0, ex.id);
  return c.json(toExercise(one('exercises', ex.id)));
});

app.put('/api/weights/:date', async (c) => {
  const kg = vNum((await body(c)).kg, 20, 400, 'Waga');
  db().prepare('INSERT INTO weights (date, kg) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET kg = excluded.kg')
    .run(vDate(c.req.param('date')), kg);
  return c.json({ ok: true });
});

app.delete('/api/weights/:date', (c) => {
  db().prepare('DELETE FROM weights WHERE date = ?').run(vDate(c.req.param('date')));
  return c.json({ ok: true });
});

app.put('/api/settings', async (c) => {
  const b = await body(c);
  const out: Row = {};
  if ('name' in b) out.name = vText(b.name, 60);
  if ('bar' in b) out.bar = vNum(b.bar, 0, 50, 'Gryf');
  if ('plates' in b && Array.isArray(b.plates)) out.plates = b.plates.map((p: unknown) => vNum(p, 0.1, 100, 'Talerz')).slice(0, 12);
  if ('sex' in b) {
    if (b.sex !== null && b.sex !== 'f' && b.sex !== 'm') throw bad('Zła płeć');
    out.sex = b.sex;
  }
  if ('born' in b) {
    if (b.born !== null && (vDate(b.born) < '1900-01-01' || b.born > today())) throw bad('Zła data urodzenia');
    out.born = b.born;
  }
  const up = db().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  tx(() => Object.entries(out).forEach(([k, v]) => up.run(k, JSON.stringify(v))));
  return c.json(out);
});

// --- zdjęcia -----------------------------------------------------------------

const MAX_UPLOAD = 40 * 1024 * 1024;

const MAX_PHOTOS = 1000;
const MIN_FREE = 5 * 1024 ** 3;
const upload = bodyLimit({ maxSize: MAX_UPLOAD, onError: () => { throw bad('Plik jest za duży (limit 40 MB)'); } });

// Zdjęcia przetwarzamy pojedynczo, żeby kilka dużych naraz nie zjadło pamięci.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
};

app.post('/api/photos', upload, async (c) => {
  if ((db().prepare('SELECT COUNT(*) AS n FROM photos').get() as Row).n >= MAX_PHOTOS) throw bad(`Limit to ${MAX_PHOTOS} zdjęć`);
  const fs = await statfs(DATA_DIR);
  if (fs.bavail * fs.bsize < MIN_FREE) throw bad('Na serwerze kończy się miejsce');
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw bad('Brak pliku');
  const input = Buffer.from(await file.arrayBuffer());
  const name = `${randomUUID()}.jpg`;
  const open = () => sharp(input, { limitInputPixels: 120e6 });
  const { info, exif } = await inTurn(async () => {
    const meta = await open().metadata();
    // rotate() stosuje orientację z EXIF; zapis bez metadanych usuwa też GPS
    const big = await open().rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true }).toFile(join(photoDir(), name));
    await open().rotate().resize(700, 700, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 }).toFile(join(photoDir(), `s-${name}`));
    return { info: big, exif: meta.exif };
  }).catch(() => { throw bad('Nie da się odczytać tego zdjęcia. Użyj JPG, PNG lub WebP.'); });
  const taken = exif?.toString('latin1').match(/(\d{4}):(\d\d):(\d\d) \d\d:\d\d:\d\d/);
  let date = vDate(form.date);
  if (taken) try { date = vDate(`${taken[1]}-${taken[2]}-${taken[3]}`); } catch { /* zostaje data z formularza */ }
  const r = db().prepare('INSERT INTO photos (date, file, w, h) VALUES (?, ?, ?, ?)').run(date, name, info.width, info.height);
  return c.json(one('photos', r.lastInsertRowid));
});

app.patch('/api/photos/:id', async (c) => {
  const p = one('photos', id(c));
  const b = await body(c);
  db().prepare('UPDATE photos SET date = ?, note = ? WHERE id = ?')
    .run('date' in b ? vDate(b.date) : p.date, 'note' in b ? vText(b.note, 200) : p.note, p.id);
  return c.json(one('photos', p.id));
});

app.delete('/api/photos/:id', async (c) => {
  const p = one('photos', id(c));
  db().prepare('DELETE FROM photos WHERE id = ?').run(p.id);
  await Promise.all([rm(join(photoDir(), p.file), { force: true }), rm(join(photoDir(), `s-${p.file}`), { force: true })]);
  return c.json({ ok: true });
});

// --- eksport danych ----------------------------------------------------------

const attach = (name: string) => ({ 'content-disposition': `attachment; filename="${name}"` });
const today = () => new Date().toISOString().slice(0, 10);

app.get('/api/export.json', (c) => c.json(snapshot(), 200, attach(`sztanga-${today()}.json`)));

app.get('/api/export.csv', (c) => {
  const rows = db().prepare(`
    SELECT e.date, x.name, s.kg, s.reps, s.warmup, e.note
    FROM sets s JOIN entries e ON e.id = s.entry_id JOIN exercises x ON x.id = e.exercise_id
    ORDER BY e.date, e.position, s.position, s.id`).all() as Row[];
  // apostrof blokuje wykonanie tekstu jako formuły w Excelu
  const q = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  const csv = ['data;ćwiczenie;kg;powtórzenia;rozgrzewka;notatka']
    .concat(rows.map((r) => [r.date, q(r.name), String(r.kg).replace('.', ','), r.reps, r.warmup ? 'tak' : '', q(r.note)].join(';')))
    .join('\r\n');
  return c.body(`\uFEFF${csv}`, 200, { 'content-type': 'text/csv; charset=utf-8', ...attach(`sztanga-${today()}.csv`) });
});

app.all('/api/*', () => { throw notFound(); });

// --- pliki -------------------------------------------------------------------

app.get('/photos/:file', async (c) => {
  const file = c.req.param('file');
  if (!/^(s-)?[0-9a-f-]{36}\.jpg$/.test(file)) throw notFound();
  const data = await readFile(join(photoDir(), file)).catch(() => { throw notFound(); });
  return c.body(new Uint8Array(data), 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' });
});
app.all('/photos/*', () => { throw notFound(); });
app.use('/assets/*', async (c, next) => {
  await next();
  if (c.res.ok) c.header('cache-control', 'public, max-age=31536000, immutable');
});
app.use('*', serveStatic({ root: './dist' }));

const port = Number(process.env.PORT ?? 8090);
const server = serve({ fetch: app.fetch, port }, () => console.log(`Sztanga działa na porcie ${port}`));
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => server.close(() => { closeAll(); accounts.close(); process.exit(0); }));
}
