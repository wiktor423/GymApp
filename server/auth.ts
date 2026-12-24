import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import * as A from './accounts.ts';

export type Env = { Variables: { user: A.User } };
const COOKIE = 'sztanga';

const fail = (status: 400 | 401 | 403 | 404 | 409 | 429, message: string) => new HTTPException(status, { message });

const secure = (c: Context) => c.req.header('x-forwarded-proto') === 'https';
const giveCookie = (c: Context, token: string) =>
  setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: secure(c), maxAge: A.SESSION_DAYS * 86400 });
const start = (c: Context, user: A.User) => {
  giveCookie(c, A.createSession(user.id));
  return c.json({ user });
};

/** Zalogowane konto albo null; przy okazji przedłuża ciasteczko. */
export function session(c: Context): A.User | null {
  const t = getCookie(c, COOKIE);
  const s = t ? A.readSession(t) : null;
  if (s?.renew) giveCookie(c, t!);
  return s?.user ?? null;
}

// Caddy dopisuje prawdziwy adres na końcu X-Forwarded-For.
const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',').pop()?.trim() || 'local';

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const vLogin = (v: unknown) => {
  const s = str(v).trim().normalize('NFC');
  if (!/^[\p{L}\p{N}._-]{3,30}$/u.test(s)) throw fail(400, 'Login: 3–30 znaków, bez spacji');
  return s;
};
const vPassword = (v: unknown) => {
  const s = str(v);
  if (s.length < 10) throw fail(400, 'Hasło musi mieć co najmniej 10 znaków');
  if (s.length > 200) throw fail(400, 'Hasło jest za długie');
  return s;
};
const json = async (c: Context): Promise<Record<string, unknown>> => {
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object') throw fail(400, 'Złe dane');
  return b;
};
const guard = (c: Context, login: string) => {
  if (A.tooMany(`ip:${ip(c)}`, 15) || A.tooMany(`login:${login.toLowerCase()}`, 60)) throw fail(429, 'Za dużo prób. Spróbuj za kwadrans.');
};
const miss = (c: Context, login: string) => {
  A.countFail(`ip:${ip(c)}`);
  A.countFail(`login:${login.toLowerCase()}`);
};
const signedIn = (c: Context) => {
  const u = session(c);
  if (!u) throw fail(401, 'Zaloguj się');
  return u;
};
const owner = (c: Context) => {
  const u = signedIn(c);
  if (!u.owner) throw fail(403, 'Brak uprawnień');
  return u;
};
const confirm = async (c: Context, u: A.User, pw: unknown) => {
  guard(c, u.login);
  if (await A.checkPassword(u.login, str(pw).slice(0, 200))) return;
  miss(c, u.login);
  throw fail(400, 'Złe obecne hasło');
};

export const auth = new Hono();
auth.use(bodyLimit({ maxSize: 10_000 }));

auth.get('/me', (c) => c.json({ user: session(c), setup: A.countUsers() === 0 }));

auth.post('/login', async (c) => {
  const b = await json(c);
  const login = str(b.login).trim().slice(0, 60);
  guard(c, login);
  const u = await A.checkPassword(login, str(b.password).slice(0, 200));
  if (!u) {
    miss(c, login);
    throw fail(401, 'Zły login lub hasło');
  }
  return start(c, u);
});

auth.post('/logout', (c) => {
  const t = getCookie(c, COOKIE);
  if (t) A.endSession(t);
  deleteCookie(c, COOKIE, { path: '/', secure: secure(c) });
  return c.json({ ok: true });
});

auth.post('/setup', async (c) => {
  if (A.countUsers() > 0) throw fail(403, 'Konto właściciela już istnieje');
  const b = await json(c);
  const u = A.createOwner(vLogin(b.login), await A.hashPassword(vPassword(b.password)));
  if (!u) throw fail(403, 'Konto właściciela już istnieje');
  return start(c, u);
});

// link idzie w treści, nie w adresie, żeby nie zostawał w logach
auth.post('/link', async (c) => {
  guard(c, '');
  const l = A.readLink(str((await json(c)).link));
  if (!l) {
    A.countFail(`ip:${ip(c)}`);
    throw fail(404, 'Ten link wygasł albo został już użyty');
  }
  return c.json({ login: l.user?.login ?? null });
});

auth.post('/register', async (c) => {
  const b = await json(c);
  const link = str(b.link);
  const l = A.readLink(link);
  if (!l || l.user) throw fail(404, 'Ten link wygasł albo został już użyty');
  const login = vLogin(b.login);
  if (A.loginTaken(login)) throw fail(409, 'Ten login jest zajęty');
  if (A.countUsers() >= A.MAX_USERS) throw fail(403, 'Nie ma już wolnych miejsc');
  const hash = await A.hashPassword(vPassword(b.password));
  if (A.loginTaken(login)) throw fail(409, 'Ten login jest zajęty');
  const u = A.createInvited(link, login, hash);
  if (!u) throw fail(404, 'Ten link wygasł albo został już użyty');
  return start(c, u);
});

auth.post('/reset', async (c) => {
  const b = await json(c);
  const hash = await A.hashPassword(vPassword(b.password));
  const l = A.readLink(str(b.link));
  if (!l?.user) throw fail(404, 'Ten link wygasł albo został już użyty');
  A.setPassword(l.user.id, hash);
  return start(c, l.user);
});

auth.post('/password', async (c) => {
  const u = signedIn(c);
  const b = await json(c);
  const next = vPassword(b.password);
  await confirm(c, u, b.current);
  A.setPassword(u.id, await A.hashPassword(next));
  return start(c, u);
});

auth.post('/delete-me', async (c) => {
  const u = signedIn(c);
  if (u.owner) throw fail(403, 'Konta właściciela nie można usunąć');
  await confirm(c, u, (await json(c)).password);
  await A.removeUser(u.id);
  deleteCookie(c, COOKIE, { path: '/', secure: secure(c) });
  return c.json({ ok: true });
});

// --- tylko właściciel ---------------------------------------------------------

auth.get('/users', (c) => {
  owner(c);
  return c.json(A.listUsers());
});
auth.post('/invite', (c) => {
  owner(c);
  if (A.countUsers() >= A.MAX_USERS) throw fail(403, `Limit to ${A.MAX_USERS} kont`);
  return c.json({ link: A.createLink(null) });
});
const target = (c: Context) => {
  const me = owner(c);
  const u = A.listUsers().find((x) => x.id === Number(c.req.param('id')));
  if (!u) throw fail(404, 'Nie znaleziono');
  if (u.id === me.id) throw fail(400, 'To Twoje konto');
  return u;
};
auth.post('/users/:id/reset', (c) => c.json({ link: A.createLink(target(c).id) }));
auth.delete('/users/:id', async (c) => {
  await A.removeUser(target(c).id);
  return c.json({ ok: true });
});
