import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { State } from '../src/lib/types.ts';
import { game, profile, recentDays } from '../src/lib/xp.ts';
import { accounts, countFail, findUser, tooMany, type User } from './accounts.ts';
import type { Env } from './auth.ts';
import { db, inSpace, tx } from './db.ts';

type Row = Record<string, any>;
const fail = (status: 400 | 404 | 409 | 429, message: string) => new HTTPException(status, { message });

accounts.exec(`
  -- jeden wiersz na parę; accepted = 0: zaproszenie od from_id czeka na to_id
  CREATE TABLE IF NOT EXISTS friends (
    from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    accepted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (from_id, to_id)
  );
  CREATE INDEX IF NOT EXISTS friends_to ON friends(to_id);
`);

const between = (a: number, b: number) =>
  accounts.prepare('SELECT * FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').get(a, b, b, a) as Row | undefined;
const accept = (from: number, to: number) =>
  accounts.prepare('UPDATE friends SET accepted = 1 WHERE from_id = ? AND to_id = ? AND accepted = 0').run(from, to).changes > 0;

// kontener chodzi w UTC, a dzień treningu to dzień w Polsce
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });
const today = () => day.format(new Date());

/** `load` czyta treningi konta, w którego przestrzeni działa. */
export function friends(load: () => Pick<State, 'entries' | 'exercises'>) {
  const app = new Hono<Env>();

  app.get('/', (c) => {
    const me = c.get('user').id;
    const rows = accounts.prepare(`
      SELECT u.id, u.login, f.accepted, f.from_id FROM friends f
      JOIN users u ON u.id = CASE f.from_id WHEN ? THEN f.to_id ELSE f.from_id END
      WHERE f.from_id = ? OR f.to_id = ? ORDER BY u.login_key`).all(me, me, me) as Row[];
    const short = (r: Row) => ({ id: r.id as number, login: r.login as string });
    return c.json({
      friends: rows.filter((r) => r.accepted).map((r) => {
        const st = inSpace(r.id, load);
        const { level, xp } = game(st, today());
        return { ...short(r), level, xp, trainings: recentDays(st, today()).length };
      }),
      incoming: rows.filter((r) => !r.accepted && r.from_id !== me).map(short),
      outgoing: rows.filter((r) => !r.accepted && r.from_id === me).map(short),
    });
  });

  app.post('/', async (c) => {
    const me = c.get('user');
    const b = await c.req.json().catch(() => null);
    const login = typeof b?.login === 'string' ? b.login.trim().slice(0, 60) : '';
    if (!login) throw fail(400, 'Podaj login');
    if (tooMany(`friend:${me.id}`, 20)) throw fail(429, 'Za dużo prób. Spróbuj za kwadrans.');
    const u: User | null = findUser(login);
    if (!u) {
      countFail(`friend:${me.id}`);
      throw fail(404, 'Nie ma takiego konta');
    }
    if (u.id === me.id) throw fail(400, 'To Twoje konto');
    const accepted = tx(() => {
      const f = between(me.id, u.id);
      if (f?.accepted) throw fail(409, 'Już jesteście znajomymi');
      if (f?.from_id === me.id) throw fail(409, 'Zaproszenie już czeka');
      if (f) return accept(u.id, me.id); // zaprosili się nawzajem
      accounts.prepare('INSERT INTO friends (from_id, to_id) VALUES (?, ?)').run(me.id, u.id);
      return false;
    }, accounts);
    return c.json({ accepted });
  });

  const other = (v: string | undefined) => {
    const n = Number(v);
    if (!Number.isInteger(n)) throw fail(404, 'Nie znaleziono');
    return n;
  };

  // przyjąć może tylko osoba zaproszona
  app.post('/:id/accept', (c) => {
    if (!accept(other(c.req.param('id')), c.get('user').id)) throw fail(404, 'Tego zaproszenia już nie ma');
    return c.json({ ok: true });
  });

  // koniec znajomości, odrzucenie albo cofnięcie zaproszenia
  app.delete('/:id', (c) => {
    const me = c.get('user').id;
    const id = other(c.req.param('id'));
    accounts.prepare('DELETE FROM friends WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(me, id, id, me);
    return c.json({ ok: true });
  });

  app.get('/:id', (c) => {
    const id = other(c.req.param('id'));
    if (!between(c.get('user').id, id)?.accepted) throw fail(404, 'Nie znaleziono');
    const { login } = accounts.prepare('SELECT login FROM users WHERE id = ?').get(id) as Row;
    // z danych osobowych znajomy dostaje tylko płeć, bo od niej zależy rysunek sylwetki
    return c.json(inSpace(id, () => {
      const sex = db().prepare("SELECT value FROM settings WHERE key = 'sex'").get() as Row | undefined;
      return { id, login, sex: sex ? JSON.parse(sex.value) : null, ...profile(load(), today()) };
    }));
  });

  return app;
}
