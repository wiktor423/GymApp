import { useState } from 'react';
import { DEFAULT_PLATES } from '../lib/calc';
import { signOut, type User } from '../lib/auth';
import { num, parseNum } from '../lib/format';
import { useStored } from '../lib/hooks';
import { useStore } from '../lib/store';
import { Dialog, Tabs } from './ui';

type Theme = 'auto' | 'light' | 'dark';

export function SettingsDialog({ user, onClose, onOpen }: { user: User; onClose: () => void; onOpen: (d: 'profile' | 'account' | 'people') => void }) {
  const { state, saveSettings, notify } = useStore();
  const s = state.settings;
  const [theme, setTheme] = useStored<Theme>('theme', 'auto');
  const [name, setName] = useState(s.name ?? '');
  const [bar, setBar] = useState(num(s.bar ?? 20, 2));
  const [plates, setPlates] = useState(s.plates ?? DEFAULT_PLATES);

  const pickTheme = (t: Theme) => {
    setTheme(t);
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  };
  const save = async () => {
    const b = parseNum(bar);
    if (await saveSettings({ name, bar: Number.isFinite(b) ? b : 20, plates })) onClose();
  };

  return (
    <Dialog title="Ustawienia" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="field">Imię na raporcie<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field short">Gryf (kg)<input inputMode="decimal" value={bar} onChange={(e) => setBar(e.target.value)} /></label>
        <div className="field">
          Dostępne talerze (kg)
          <div className="chips">
            {DEFAULT_PLATES.map((p) => (
              <button type="button" key={p} aria-pressed={plates.includes(p)} onClick={() => setPlates(plates.includes(p) ? plates.filter((x) => x !== p) : [...plates, p])}>
                {num(p, 2)}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          Motyw
          <Tabs label="Motyw" value={theme} onChange={pickTheme} options={[{ id: 'auto', name: 'Systemowy' }, { id: 'light', name: 'Jasny' }, { id: 'dark', name: 'Ciemny' }]} />
        </div>
        <div className="field">
          Dane
          <div className="row">
            <a className="btn" href="/api/export.csv" download>CSV</a>
            <a className="btn" href="/api/export.json" download>JSON</a>
          </div>
        </div>
        <div className="field">
          Konto: {user.login}
          <div className="row">
            <button type="button" className="btn" onClick={() => onOpen('profile')}>Profil</button>
            <button type="button" className="btn" onClick={() => onOpen('account')}>{user.owner ? 'Hasło' : 'Hasło i konto'}</button>
            {user.owner && <button type="button" className="btn" onClick={() => onOpen('people')}>Zaproś innych</button>}
            <button type="button" className="btn" onClick={() => signOut().catch((e: Error) => notify(e.message, { error: true }))}>Wyloguj</button>
          </div>
        </div>
        <footer><button className="btn main">Zapisz</button></footer>
      </form>
    </Dialog>
  );
}
