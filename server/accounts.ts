import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, adoptLegacy, dropSpace, tx } from './db.ts';

export type User = { id: number; login: string; owner: boolean };
type Row = Record<string, any>;

export const accounts = new DatabaseSync(join(DATA_DIR, 'accounts.db'));
accounts.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    login TEXT NOT NULL,
    login_key TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    owner INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  -- user_id puste: zaproszenie do założenia konta; ustawione: link do nowego hasła
  CREATE TABLE IF NOT EXISTS links (
    hash TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
`);

const DAY = 864e5;
export const SESSION_DAYS = 60;
const LINK_DAYS = 7;
export const MAX_USERS = 50;

// W bazie leżą tylko skróty tokenów, więc jej kopia nie wystarczy do zalogowania.
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const key = (login: string) => login.normalize('NFC').toLowerCase();

// --- hasła -------------------------------------------------------------------

const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFC'), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await derive(pw, salt)).toString('base64')}`;
}
async function verify(pw: string, stored: string) {
  const [salt, want] = stored.split(':').map((x) => Buffer.from(x, 'base64'));
  return timingSafeEqual(await derive(pw, salt), want);
}
// Nieznany login kosztuje tyle samo czasu co zły, żeby nie dało się zgadywać loginów.
const DUMMY = await hashPassword(token());

// --- konta -------------------------------------------------------------------

const toUser = (r: Row): User => ({ id: r.id, login: r.login, owner: !!r.owner });
const byId = (id: number) => accounts.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;

export const countUsers = () => (accounts.prepare('SELECT COUNT(*) AS n FROM users').get() as Row).n as number;
export const loginTaken = (login: string) => !!accounts.prepare('SELECT 1 FROM users WHERE login_key = ?').get(key(login));
export const findUser = (login: string): User | null => {
  const r = accounts.prepare('SELECT * FROM users WHERE login_key = ?').get(key(login)) as Row | undefined;
  return r ? toUser(r) : null;
};
export const listUsers = () =>
  (accounts.prepare('SELECT * FROM users ORDER BY id').all() as Row[]).map((r) => ({ ...toUser(r), created: r.created as number }));

export async function checkPassword(login: string, pw: string): Promise<User | null> {
  const r = accounts.prepare('SELECT * FROM users WHERE login_key = ?').get(key(login)) as Row | undefined;
  const good = await verify(pw, r?.password ?? DUMMY);
  return r && good ? toUser(r) : null;
}

const insertUser = (login: string, hash: string, owner: boolean) =>
  Number(accounts.prepare('INSERT INTO users (login, login_key, password, owner, created) VALUES (?, ?, ?, ?, ?)')
    .run(login, key(login), hash, owner ? 1 : 0, Date.now()).lastInsertRowid);

/** Pierwsze konto: właściciel, przejmuje dane sprzed wprowadzenia kont. */
export const createOwner = (login: string, hash: string): User | null =>
  tx(() => {
    if (countUsers() > 0) return null;
    const id = insertUser(login, hash, true);
    adoptLegacy(id);
    return { id, login, owner: true };
  }, accounts);

export const createInvited = (link: string, login: string, hash: string): User | null =>
  tx(() => {
    const used = accounts.prepare('DELETE FROM links WHERE hash = ? AND user_id IS NULL AND expires > ?').run(sha(link), Date.now());
    return used.changes ? { id: insertUser(login, hash, false), login, owner: false } : null;
  }, accounts);

export function setPassword(userId: number, hash: string) {
  tx(() => {
    accounts.prepare('UPDATE users SET password = ? WHERE id = ?').run(hash, userId);
    accounts.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    accounts.prepare('DELETE FROM links WHERE user_id = ?').run(userId);
  }, accounts);
}

export async function removeUser(userId: number) {
  accounts.prepare('DELETE FROM users WHERE id = ?').run(userId);
  await dropSpace(userId);
}

// --- linki -------------------------------------------------------------------

export function createLink(userId: number | null) {
  accounts.prepare('DELETE FROM links WHERE expires <= ?').run(Date.now());
  const t = token();
  accounts.prepare('INSERT INTO links (hash, user_id, expires) VALUES (?, ?, ?)').run(sha(t), userId, Date.now() + LINK_DAYS * DAY);
  return t;
}
/** null: link nieważny; user null: zaproszenie; user: nowe hasło dla tego konta. */
export function readLink(t: string): { user: User | null } | null {
  const l = accounts.prepare('SELECT user_id FROM links WHERE hash = ? AND expires > ?').get(sha(t), Date.now()) as Row | undefined;
  if (!l) return null;
  const u = l.user_id === null ? null : byId(l.user_id);
  return { user: u ? toUser(u) : null };
}

// --- sesje -------------------------------------------------------------------

export function createSession(userId: number) {
  accounts.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  const t = token();
  accounts.prepare('INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)').run(sha(t), userId, Date.now() + SESSION_DAYS * DAY);
  return t;
}
/** renew: sesja jest w drugiej połowie życia i właśnie została przedłużona. */
export function readSession(t: string): { user: User; renew: boolean } | null {
  const r = accounts.prepare('SELECT u.*, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?')
    .get(sha(t), Date.now()) as Row | undefined;
  if (!r) return null;
  const renew = r.expires - Date.now() < (SESSION_DAYS / 2) * DAY;
  if (renew) accounts.prepare('UPDATE sessions SET expires = ? WHERE hash = ?').run(Date.now() + SESSION_DAYS * DAY, sha(t));
  return { user: toUser(r), renew };
}
export const endSession = (t: string) => void accounts.prepare('DELETE FROM sessions WHERE hash = ?').run(sha(t));

// --- hamulec na zgadywanie haseł ---------------------------------------------

const fails = new Map<string, { n: number; until: number }>();
const WINDOW = 15 * 60_000;
export const tooMany = (k: string, limit: number) => {
  const f = fails.get(k);
  return !!f && f.until > Date.now() && f.n >= limit;
};
export const countFail = (k: string) => {
  const now = Date.now();
  if (fails.size > 5000) for (const [x, f] of fails) if (f.until <= now) fails.delete(x);
  const f = fails.get(k);
  if (f && f.until > now) f.n++;
  else fails.set(k, { n: 1, until: now + WINDOW });
};
