import { useEffect, useState } from 'react';
import { restart, send, type User } from '../lib/auth';
import { dayYear, toIso } from '../lib/format';
import { useStore } from '../lib/store';
import { Dialog } from './ui';

export function AccountDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { notify } = useStore();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [gone, setGone] = useState<string | null>(null);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); }
  };

  return (
    <Dialog title={user.login} onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await send('POST', 'password', { current, password: next });
          notify('Hasło zmienione');
          onClose();
        });
      }}>
        <input type="text" name="username" autoComplete="username" value={user.login} readOnly hidden />
        <label className="field">Obecne hasło<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="field">Nowe hasło (min. 10 znaków)<input type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} /></label>
        {error && gone === null && <p className="form-error" role="alert">{error}</p>}
        <footer><button className="btn main">Zmień hasło</button></footer>
      </form>
      {!user.owner && (
        <form className="form danger" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await send('POST', 'delete-me', { password: gone });
            restart();
          });
        }}>
          {gone === null ? (
            <button type="button" className="link" onClick={() => { setError(''); setGone(''); }}>Usuń konto</button>
          ) : (
            <>
              <label className="field">Hasło, żeby usunąć konto, treningi i zdjęcia<input autoFocus type="password" autoComplete="current-password" required value={gone} onChange={(e) => setGone(e.target.value)} /></label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="row"><button className="btn main">Usuń na zawsze</button><button type="button" className="btn" onClick={() => setGone(null)}>Zostaw</button></div>
            </>
          )}
        </form>
      )}
    </Dialog>
  );
}

type Row = User & { created: number };

export function PeopleDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { notify } = useStore();
  const [list, setList] = useState<Row[]>([]);
  const [link, setLink] = useState<{ title: string; url: string } | null>(null);
  const [sure, setSure] = useState<number | null>(null);

  const run = async (fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { notify((e as Error).message, { error: true }); }
  };
  const load = () => run(async () => setList(await send<Row[]>('GET', 'users')));
  useEffect(() => void load(), []);

  const make = (path: string, page: string, title: string) =>
    run(async () => {
      const r = await send<{ link: string }>('POST', path);
      setLink({ title, url: `${location.origin}/#/${page}/${r.link}` });
    });

  return (
    <Dialog title="Konta" onClose={onClose}>
      <div className="form">
        <ul className="people">
          {list.map((u) => (
            <li key={u.id}>
              <div><b>{u.login}</b><span>od {dayYear(toIso(new Date(u.created)))}</span></div>
              {u.id !== user.id && (sure === u.id ? (
                <>
                  <button className="link" onClick={() => run(async () => { await send('DELETE', `users/${u.id}`); setSure(null); setLink(null); await load(); })}>Usuń z danymi</button>
                  <button className="link" onClick={() => setSure(null)}>Zostaw</button>
                </>
              ) : (
                <>
                  <button className="link" onClick={() => make(`users/${u.id}/reset`, 'haslo', `Nowe hasło: ${u.login}`)}>Nowe hasło</button>
                  <button className="link" onClick={() => setSure(u.id)}>Usuń</button>
                </>
              ))}
            </li>
          ))}
        </ul>
        {link && (
          <label className="field">{link.title}
            <span className="row">
              <input readOnly value={link.url} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => run(async () => { await navigator.clipboard.writeText(link.url); notify('Skopiowano'); })}>Kopiuj</button>
            </span>
            Jednorazowy, ważny 7 dni
          </label>
        )}
        <footer><button className="btn main" onClick={() => make('invite', 'zaproszenie', 'Zaproszenie')}>Zaproś</button></footer>
      </div>
    </Dialog>
  );
}
