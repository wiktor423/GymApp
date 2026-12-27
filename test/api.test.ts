import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';

const dir = mkdtempSync(join(tmpdir(), 'sztanga-'));
const PASSWORD = 'haslo-do-testow';
let base = '';
let stop = async () => {};

const freePort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => ok(port));
    });
  });

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.ts'], {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dir },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const exited = new Promise((ok) => p.once('exit', ok));
  stop = async () => {
    p.kill('SIGKILL');
    await exited;
  };
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error('Serwer nie wstał');
});
after(async () => {
  await stop();
  rmSync(dir, { recursive: true, force: true });
});

type Opts = { cookie?: string; method?: string; body?: unknown; origin?: string };
async function call(path: string, { cookie, method, body, origin }: Opts = {}) {
  const raw = body instanceof FormData;
  const r = await fetch(base + path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(cookie && { cookie }),
      ...(origin && { origin }),
      ...(body !== undefined && !raw && { 'content-type': 'application/json' }),
    },
    body: raw ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* CSV, JPG albo HTML */ }
  return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

let owner = '';
let guest = '';

test('bez konta nic nie widać', async () => {
  for (const p of ['/api/state', '/api/export.json', '/api/export.csv', '/api/auth/users']) {
    assert.equal((await call(p)).status, 401, p);
  }
  assert.equal((await call('/photos/00000000-0000-0000-0000-000000000000.jpg')).status, 401);
});

test('właściciel zakłada się tylko raz', async () => {
  assert.equal((await call('/api/auth/setup', { body: { login: 'ola', password: 'krotkie' } })).status, 400);
  const r = await call('/api/auth/setup', { body: { login: 'ola', password: PASSWORD } });
  assert.equal(r.status, 200);
  owner = r.cookie;
  assert.equal((await call('/api/auth/setup', { body: { login: 'inny', password: PASSWORD } })).status, 403);
});

test('konto z zaproszenia: link działa raz', async () => {
  assert.equal((await call('/api/auth/register', { body: { link: 'zmyslony', login: 'jan', password: PASSWORD } })).status, 404);
  const { link } = (await call('/api/auth/invite', { cookie: owner, method: 'POST' })).data;
  const r = await call('/api/auth/register', { body: { link, login: 'jan', password: PASSWORD } });
  assert.equal(r.status, 200);
  guest = r.cookie;
  assert.equal((await call('/api/auth/register', { body: { link, login: 'ktos', password: PASSWORD } })).status, 404);
  assert.equal((await call('/api/auth/invite', { cookie: guest, method: 'POST' })).status, 403);
});

test('logowanie', async () => {
  assert.equal((await call('/api/auth/login', { body: { login: 'ola', password: 'nie-to-haslo' } })).status, 401);
  const r = await call('/api/auth/login', { body: { login: 'ola', password: PASSWORD } });
  assert.equal(r.status, 200);
  assert.equal((await call('/api/auth/logout', { cookie: r.cookie, method: 'POST' })).status, 200);
  assert.equal((await call('/api/state', { cookie: r.cookie })).status, 401);
});

test('serie: zapis, poprawka, usunięcie, eksport', async () => {
  const e = (await call('/api/entries', { cookie: owner, body: { date: '2026-03-02', exerciseId: 1 } })).data;
  const added = await call(`/api/entries/${e.id}/sets`, { cookie: owner, body: { kg: 82.5, reps: 5 } });
  assert.equal(added.status, 200);
  const set = added.data.sets[0];
  const fixed = await call(`/api/sets/${set.id}`, { cookie: owner, method: 'PATCH', body: { reps: 6 } });
  assert.deepEqual([fixed.data.sets[0].kg, fixed.data.sets[0].reps], [82.5, 6]);
  assert.match((await call('/api/export.csv', { cookie: owner })).data, /2026-03-02;.+;82,5;6;/);
  assert.deepEqual((await call(`/api/sets/${set.id}`, { cookie: owner, method: 'DELETE' })).data.sets, []);
});

test('złe dane są odrzucane', async () => {
  const e = (await call('/api/entries', { cookie: owner, body: { date: '2026-03-02', exerciseId: 1 } })).data;
  assert.equal((await call('/api/entries', { cookie: owner, body: { date: '2.03.2026', exerciseId: 1 } })).status, 400);
  assert.equal((await call('/api/entries', { cookie: owner, body: { date: '2026-03-02', exerciseId: 99999 } })).status, 404);
  for (const s of [{ kg: -1, reps: 5 }, { kg: 100, reps: 0 }, { kg: '100', reps: 5 }]) {
    assert.equal((await call(`/api/entries/${e.id}/sets`, { cookie: owner, body: s })).status, 400);
  }
  assert.equal((await call('/api/weights/2026-03-02', { cookie: owner, method: 'PUT', body: { kg: 80 }, origin: 'https://obca.example' })).status, 403);
});

test('profil: płeć i data urodzenia', async () => {
  const put = (body: unknown) => call('/api/settings', { cookie: owner, method: 'PUT', body });
  for (const b of [{ sex: 'x' }, { born: '17.05.1994' }, { born: '1850-01-01' }, { born: '2999-01-01' }]) assert.equal((await put(b)).status, 400, JSON.stringify(b));
  assert.equal((await put({ bar: 15, sex: 'f', born: '1994-05-17' })).status, 200);
  assert.equal((await put({ born: null })).status, 200);
  const { settings } = (await call('/api/state', { cookie: owner })).data;
  assert.deepEqual(settings, { bar: 15, sex: 'f', born: null });
});

test('konta nie widzą swoich danych', async () => {
  const jpg = await sharp({ create: { width: 60, height: 80, channels: 3, background: '#777' } }).jpeg().toBuffer();
  const form = new FormData();
  form.set('date', '2026-03-02');
  form.set('file', new File([new Uint8Array(jpg)], 'a.jpg', { type: 'image/jpeg' }));
  const photo = await call('/api/photos', { cookie: owner, body: form });
  assert.equal(photo.status, 200, JSON.stringify(photo.data));
  assert.equal((await call(`/photos/${photo.data.file}`, { cookie: owner })).status, 200);
  assert.equal((await call(`/photos/${photo.data.file}`, { cookie: guest })).status, 404);

  const mine = (await call('/api/state', { cookie: owner })).data;
  const theirs = (await call('/api/state', { cookie: guest })).data;
  assert.deepEqual([mine.entries.length, mine.photos.length], [1, 1]);
  assert.deepEqual([theirs.entries.length, theirs.photos.length], [0, 0]);
});

test('znajomi: zaproszenie, zgoda, profil, koniec', async () => {
  const id = async (cookie: string) => (await call('/api/auth/me', { cookie })).data.user.id;
  const [ola, jan] = [await id(owner), await id(guest)];
  const list = async (cookie: string) => (await call('/api/friends', { cookie })).data;

  assert.equal((await call('/api/friends')).status, 401);
  assert.equal((await call('/api/friends', { cookie: owner, body: { login: 'nikt' } })).status, 404);
  assert.equal((await call('/api/friends', { cookie: owner, body: { login: 'OLA' } })).status, 400);
  assert.deepEqual((await call('/api/friends', { cookie: owner, body: { login: 'Jan' } })).data, { accepted: false });
  assert.equal((await call('/api/friends', { cookie: owner, body: { login: 'jan' } })).status, 409);

  // przed zgodą nikt nic nie widzi, a zapraszający nie przyjmie sam za kogoś
  assert.equal((await call(`/api/friends/${jan}`, { cookie: owner })).status, 404);
  assert.equal((await call(`/api/friends/${ola}`, { cookie: guest })).status, 404);
  assert.equal((await call(`/api/friends/${jan}/accept`, { cookie: owner, method: 'POST' })).status, 404);
  assert.deepEqual((await list(owner)).outgoing, [{ id: jan, login: 'jan' }]);
  assert.deepEqual((await list(guest)).incoming, [{ id: ola, login: 'ola' }]);

  assert.equal((await call(`/api/friends/${ola}/accept`, { cookie: guest, method: 'POST' })).status, 200);
  const seen = await list(guest);
  assert.deepEqual([seen.incoming, seen.friends.length, seen.friends[0].login], [[], 1, 'ola']);

  // znajomy dostaje podsumowanie: bez notatek, wagi, zdjęć i listy treningów
  await call('/api/weights/2026-03-02', { cookie: owner, method: 'PUT', body: { kg: 81.7 } });
  await call('/api/entries', { cookie: owner, body: { date: '2026-03-04', exerciseId: 2, note: 'tajna notatka', sets: [{ kg: 100, reps: 5 }] } });
  const about = { sex: 'f', born: '1994-05-17' };
  assert.deepEqual((await call('/api/settings', { cookie: owner, method: 'PUT', body: about })).data, about);
  const p = await call(`/api/friends/${ola}`, { cookie: guest });
  assert.equal(p.status, 200);
  assert.deepEqual(Object.keys(p.data).sort(), ['best', 'from', 'id', 'kg', 'ladders', 'level', 'load', 'login', 'records', 'sets', 'sex', 'streak', 'to', 'trainings', 'weeks', 'xp']);
  assert.equal(p.data.best[0].name, 'Przysiad ze sztangą');
  assert.equal(p.data.sex, 'f');
  assert.doesNotMatch(JSON.stringify(p.data), /tajna|81\.7|\.jpg|1994/);
  assert.equal(p.data.xp, 20 + 40 + 60 + 80 + 100);
  // znajomość nie otwiera reszty konta
  assert.equal((await call('/api/state', { cookie: guest })).data.entries.length, 0);

  assert.equal((await call(`/api/friends/${jan}`, { cookie: owner, method: 'DELETE' })).status, 200);
  assert.equal((await call(`/api/friends/${ola}`, { cookie: guest })).status, 404);
  assert.deepEqual(await list(guest), { friends: [], incoming: [], outgoing: [] });

  // zaproszenie w obie strony od razu łączy
  await call('/api/friends', { cookie: guest, body: { login: 'ola' } });
  assert.deepEqual((await call('/api/friends', { cookie: owner, body: { login: 'jan' } })).data, { accepted: true });
  // usunięte konto znika ze znajomych
  assert.equal((await call(`/api/auth/users/${jan}`, { cookie: owner, method: 'DELETE' })).status, 200);
  assert.deepEqual((await list(owner)).friends, []);
});
