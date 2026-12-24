import { lazy, Suspense, useState } from 'react';
import { AccountDialog, PeopleDialog } from './components/Account';
import { Logo } from './components/Logo';
import { SettingsDialog } from './components/Settings';
import { Icon } from './components/ui';
import type { User } from './lib/auth';
import { useRoute, type Page } from './lib/hooks';
import { useStore } from './lib/store';
import { BodyPage } from './pages/BodyPage';
import { Photos } from './pages/Photos';
import { Progress } from './pages/Progress';
import { Training } from './pages/Training';

const Report = lazy(() => import('./pages/Report'));

const NAV: [Page, string][] = [
  ['trening', 'Trening'],
  ['postepy', 'Postępy'],
  ['cialo', 'Ciało'],
  ['zdjecia', 'Zdjęcia'],
  ['raport', 'Raport'],
];

export function App({ user }: { user: User }) {
  const { page, arg } = useRoute();
  const { toast, closeToast } = useStore();
  const [dialog, setDialog] = useState<'settings' | 'account' | 'people' | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      <header className="top">
        <a className="logo" href="#/trening">
          <Logo />
          Sztanga
        </a>
        <nav>
          {NAV.map(([p, n]) => <a key={p} href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>{n}</a>)}
        </nav>
        <button className="ic" onClick={() => setDialog('settings')} aria-label="Ustawienia"><Icon name="gear" /></button>
      </header>
      <main key={page} className={`page-${page}`}>
        {page === 'trening' && <Training arg={arg} />}
        {page === 'postepy' && <Progress arg={arg} />}
        {page === 'cialo' && <BodyPage />}
        {page === 'zdjecia' && <Photos />}
        {page === 'raport' && <Suspense><Report /></Suspense>}
      </main>
      {dialog === 'settings' && <SettingsDialog user={user} onClose={close} onOpen={setDialog} />}
      {dialog === 'account' && <AccountDialog user={user} onClose={close} />}
      {dialog === 'people' && <PeopleDialog user={user} onClose={close} />}
      <div className="toasts" role="status">
        {toast && (
          <div key={toast.id} className={`toast${toast.error ? ' error' : ''}`}>
            {toast.text}
            {toast.undo && <button onClick={() => { toast.undo!(); closeToast(); }}>Cofnij</button>}
          </div>
        )}
      </div>
    </>
  );
}
