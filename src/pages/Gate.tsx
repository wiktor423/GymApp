import { useEffect, useState, type ReactNode } from 'react';
import { Logo } from '../components/Logo';
import { Tabs } from '../components/ui';
import { SEXES, type Sex } from '../data/bodies';
import { restart, send, type User } from '../lib/auth';

type Mode =
  | { kind: 'login' }
  | { kind: 'setup' }
  | { kind: 'register'; link: string }
  | { kind: 'reset'; link: string; login: string }
  | { kind: 'dead'; text: string };

const TITLES = { login: 'Zaloguj się', setup: 'Pierwsze konto', register: 'Nowe konto', reset: 'Nowe hasło', dead: 'Link nie działa' };
const BUTTONS = { login: 'Zaloguj', setup: 'Załóż konto', register: 'Załóż konto', reset: 'Zapisz hasło' };

/** Wpuszcza do aplikacji zalogowanych, resztę kieruje na logowanie, zaproszenie albo nowe hasło. */
export function Gate({ children }: { children: (user: User) => ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const [, page, link] = location.hash.split('/');
      if ((page === 'zaproszenie' || page === 'haslo') && link) {
        try {
          const { login } = await send<{ login: string | null }>('POST', 'link', { link });
          setMode(login === null ? { kind: 'register', link } : { kind: 'reset', link, login });
        } catch (e) {
          setMode({ kind: 'dead', text: (e as Error).message });
        }
        return;
      }
      const me = await send<{ user: User | null; setup: boolean }>('GET', 'me');
      if (me.user) setUser(me.user);
      else setMode({ kind: me.setup ? 'setup' : 'login' });
    };
    load().catch((e: Error) => setError(e.message));
    // link otwarty w karcie, w której aplikacja już działa
    const f = () => /^#\/(zaproszenie|haslo)\//.test(location.hash) && location.reload();
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  if (error) return <div className="boot"><p>{error}</p><button className="btn" onClick={() => location.reload()}>Spróbuj ponownie</button></div>;
  if (user) return children(user);
  return mode && <Form mode={mode} />;
}

function Form({ mode }: { mode: Mode }) {
  const [login, setLogin] = useState(mode.kind === 'reset' ? mode.login : '');
  const [password, setPassword] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fresh = mode.kind !== 'login';

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await send('POST', mode.kind, { login, password, link: 'link' in mode ? mode.link : undefined });
      // konto już jest; gdyby to się nie udało, płeć można ustawić w profilu
      if (sex) await fetch('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sex }) }).catch(() => {});
      restart();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="gate">
      <div className="logo"><Logo />Sztanga</div>
      <h1>{TITLES[mode.kind]}</h1>
      {mode.kind === 'dead' ? (
        <>
          <p>{mode.text}.</p>
          <button className="btn big" onClick={restart}>Przejdź do logowania</button>
        </>
      ) : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label className="field">Login
            <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus={mode.kind !== 'reset'} readOnly={mode.kind === 'reset'} value={login} onChange={(e) => setLogin(e.target.value)} />
          </label>
          <label className="field">{fresh ? 'Hasło (min. 10 znaków)' : 'Hasło'}
            <input name="password" type="password" autoComplete={fresh ? 'new-password' : 'current-password'} required minLength={fresh ? 10 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {(mode.kind === 'register' || mode.kind === 'setup') && (
            <div className="field">Płeć (opcjonalnie)<Tabs label="Płeć" value={sex} onChange={setSex} options={SEXES} /></div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn main big" disabled={busy}>{BUTTONS[mode.kind]}</button>
        </form>
      )}
    </div>
  );
}
