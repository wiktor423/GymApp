import { lazy, Suspense, useState } from 'react';
import { AccountDialog, PeopleDialog } from './components/Account';
import { Plate } from './components/Level';
import { Logo } from './components/Logo';
import { ProfileDialog } from './components/ProfileDialog';
import { SettingsDialog } from './components/Settings';
import { Icon } from './components/ui';
import type { User } from './lib/auth';
import { useRoute, type Page } from './lib/hooks';
import { useStore } from './lib/store';
import { BodyPage } from './pages/BodyPage';
import { Photos } from './pages/Photos';
import { Profile } from './pages/Profile';
import { Progress } from './pages/Progress';
import { Training } from './pages/Training';

const Report = lazy(() => import('./pages/Report'));

const NAV: [Page, string][] = [
  ['trening', 'Trening'],
  ['postepy', 'Postępy'],
  ['cialo', 'Ciało'],
  ['zdjecia', 'Zdjęcia'],
  ['raport', 'Raport'],
  ['profil', 'Profil'],
];

export function App({ user }: { user: User }) {
  const { page, arg } = useRoute();
  const { toast, closeToast, friends } = useStore();
  const [dialog, setDialog] = useState<'settings' | 'profile' | 'account' | 'people' | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      <header className="top">
        <a className="logo" href="#/trening">
          <Logo />
          Sztanga
        </a>
        <nav>
          {NAV.map(([p, n]) => <a key={p} href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>{n}{p === 'profil' && !!friends?.incoming.length && <i className="badge" aria-label="nowe zaproszenie">{friends.incoming.length}</i>}</a>)}
        </nav>
        <button className="ic" onClick={() => setDialog('settings')} aria-label="Ustawienia"><Icon name="gear" /></button>
      </header>
      <main key={page} className={`page-${page}`}>
        {page === 'trening' && <Training arg={arg} />}
        {page === 'postepy' && <Progress arg={arg} />}
        {page === 'cialo' && <BodyPage />}
        {page === 'zdjecia' && <Photos />}
        {page === 'profil' && <Profile user={user} arg={arg} onEdit={() => setDialog('profile')} />}
        {page === 'raport' && <Suspense><Report /></Suspense>}
      </main>
      {dialog === 'settings' && <SettingsDialog user={user} onClose={close} onOpen={setDialog} />}
      {dialog === 'profile' && <ProfileDialog onClose={close} />}
      {dialog === 'account' && <AccountDialog user={user} onClose={close} />}
      {dialog === 'people' && <PeopleDialog user={user} onClose={close} />}
      <div className="toasts" role="status">
        {toast && (
          <div key={toast.id} className={`toast${toast.error ? ' error' : ''}`}>
            {toast.level && <Plate level={toast.level} size={44} />}
            {toast.text}
            {toast.xp && <b className="plus">+{toast.xp} XP</b>}
            {toast.undo && <button onClick={() => { toast.undo!(); closeToast(); }}>Cofnij</button>}
          </div>
        )}
      </div>
    </>
  );
}
