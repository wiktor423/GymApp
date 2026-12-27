import { useEffect, useMemo, useState } from 'react';
import { Body, HeatLegend } from '../components/Body';
import { Goals, Ladders } from '../components/Goals';
import { LevelHead, Plate } from '../components/Level';
import { Icon } from '../components/ui';
import { MUSCLE_IDS, MUSCLES } from '../data/muscles';
import type { Sex } from '../data/bodies';
import type { User } from '../lib/auth';
import { level, WEEK_STEPS } from '../lib/calc';
import { ageOn, cap, dayMonth, dayShort, dayYear, daysBetween, monthName, num, plural, setText, todayIso } from '../lib/format';
import { go } from '../lib/hooks';
import { call, useStore } from '../lib/store';
import { DAY_XP, profile, RECORD_XP, recentDays, type Best, type Profile as Data } from '../lib/xp';

export function Profile({ user, arg, onEdit }: { user: User; arg: string; onEdit: () => void }) {
  if (arg === 'podglad') return <Preview user={user} />;
  if (/^\d+$/.test(arg)) return <Friend key={arg} id={Number(arg)} />;
  return <Mine user={user} onEdit={onEdit} />;
}

const days = (n: number) => (n === 1 ? 'ostatni dzień' : `jeszcze ${n} dni`);

function Mine({ user, onEdit }: { user: User; onEdit: () => void }) {
  const { state, game } = useStore();
  const today = todayIso();
  const [y, m] = today.split('-').map(Number);
  const monthLeft = new Date(y, m, 0).getDate() - Number(today.slice(8)) + 1;
  const weekLeft = 7 - ((new Date(`${today}T12:00:00`).getDay() + 6) % 7);
  const { born } = state.settings;
  const age = born ? ageOn(born, today) : null;
  const kg = state.weights.at(-1)?.kg;
  const about = [age !== null && `${age} ${plural(age, 'rok', 'lata', 'lat')}`, kg && `${num(kg)} kg`].filter(Boolean).join(', ');
  return (
    <div className="profile">
      <LevelHead login={user.login} level={game}>
        {about && <span>{about}</span>}
        <button className="link" onClick={onEdit}>Edytuj profil</button>
      </LevelHead>
      <div className="profile-cols">
        <div className="stack">
          <section>
            <header className="sub"><h2>Ten tydzień</h2><span>{days(weekLeft)}</span></header>
            <Goals goals={game.week} />
          </section>
          <section>
            <header className="sub"><h2>{cap(monthName(today))}</h2><span>{days(monthLeft)}</span></header>
            <Goals goals={game.month} />
          </section>
        </div>
        <div className="stack">
          <Friends user={user} />
        </div>
      </div>
      <section>
        <header className="sub"><h2>Progi</h2></header>
        <Ladders ladders={game.ladders} />
      </section>
      <section>
        <header className="sub"><h2>Zdobyte XP</h2><span>trening +{DAY_XP}, rekord +{RECORD_XP}</span></header>
        <Gains />
      </section>
    </div>
  );
}

function Gains() {
  const { game } = useStore();
  const [all, setAll] = useState(false);
  if (!game.gains.length) return <p className="none">Pierwsze wpadną po zapisaniu serii</p>;
  return (
    <>
      <ul className="gains">
        {(all ? game.gains : game.gains.slice(0, 10)).map((g) => (
          <li key={g.key}><span>{dayShort(g.date)}</span><b>{g.text}</b><em>+{g.xp}</em></li>
        ))}
      </ul>
      {!all && game.gains.length > 10 && <button className="link" onClick={() => setAll(true)}>Pokaż wszystkie ({game.gains.length})</button>}
    </>
  );
}

function Friends({ user }: { user: User }) {
  const { state, game, friends, loadFriends, addFriend, acceptFriend, dropFriend } = useStore();
  const [login, setLogin] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => void loadFriends(), [loadFriends]);

  const today = todayIso();
  const me = { id: user.id, login: user.login, level: game.level, xp: game.xp, trainings: recentDays(state, today).length };
  const ranking = [me, ...(friends?.friends ?? [])].sort((a, b) => b.xp - a.xp);

  const invite = async () => {
    if (busy) return;
    setBusy(true);
    if (await addFriend(login.trim())) setLogin('');
    setBusy(false);
  };

  return (
    <section className="friends">
      <header className="sub"><h2>Znajomi</h2><button className="link" onClick={() => go('profil', 'podglad')}>Co widzą znajomi</button></header>
      {friends?.incoming.map((f) => (
        <div key={f.id} className="invite">
          <p><b>{f.login}</b> zaprasza Cię do znajomych</p>
          <button className="btn main" onClick={() => acceptFriend(f.id)}>Przyjmij</button>
          <button className="btn" onClick={() => dropFriend(f.id)}>Odrzuć</button>
        </div>
      ))}
      <ol className="ranking">
        {ranking.map((f) => (
          <li key={f.id}>
            <a href={f.id === user.id ? '#/profil/podglad' : `#/profil/${f.id}`} aria-current={f.id === user.id ? 'true' : undefined}>
              <Plate level={f.level} size={40} />
              <div><b>{f.login}</b><span>{f.trainings} {plural(f.trainings, 'trening', 'treningi', 'treningów')} w 4 tygodnie</span></div>
              <em>{num(f.xp, 0)} XP</em>
            </a>
          </li>
        ))}
        {friends?.outgoing.map((f) => (
          <li key={f.id} className="waiting">
            <div><b>{f.login}</b><span>zaproszenie czeka</span></div>
            <button className="link" onClick={() => dropFriend(f.id)}>Cofnij</button>
          </li>
        ))}
      </ol>
      <form className="friend-add" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
        <input className="search" required maxLength={30} placeholder="Login znajomego" aria-label="Login znajomego" autoComplete="off" autoCapitalize="none" spellCheck={false} value={login} onChange={(e) => setLogin(e.target.value)} />
        <button className="btn" disabled={busy}>Zaproś</button>
      </form>
    </section>
  );
}

// --- profil, jaki widzą znajomi -----------------------------------------------

function Preview({ user }: { user: User }) {
  const { state } = useStore();
  const today = todayIso();
  const data = useMemo(() => profile(state, today), [state, today]);
  return <Summary login={user.login} sex={state.settings.sex} data={data} />;
}

type FriendData = Data & { login: string; sex: Sex | null };

function Friend({ id }: { id: number }) {
  const { dropFriend } = useStore();
  const [data, setData] = useState<FriendData | null>(null);
  const [error, setError] = useState('');
  const [sure, setSure] = useState(false);
  useEffect(() => {
    let on = true;
    call<FriendData>('GET', `/api/friends/${id}`).then((d) => on && setData(d), (e: Error) => on && setError(e.message));
    return () => { on = false; };
  }, [id]);

  if (error)
    return (
      <div className="empty">
        <h1>{error}</h1>
        <button className="btn" onClick={() => go('profil')}>Wróć</button>
      </div>
    );
  if (!data) return null;
  return (
    <Summary login={data.login} sex={data.sex} data={data}>
      <footer className="unfriend">
        {sure ? (
          <>
            <button className="btn main" onClick={async () => { if (await dropFriend(id)) go('profil'); }}>Usuń ze znajomych</button>
            <button className="btn" onClick={() => setSure(false)}>Zostaw</button>
          </>
        ) : <button className="link" onClick={() => setSure(true)}>Usuń ze znajomych</button>}
      </footer>
    </Summary>
  );
}

function Summary({ login, sex = null, data, children }: { login: string; sex?: Sex | null; data: Data; children?: React.ReactNode }) {
  const figures: [string, string][] = [
    [num(data.trainings, 0), plural(data.trainings, 'trening', 'treningi', 'treningów')],
    [num(data.sets, 0), plural(data.sets, 'seria', 'serie', 'serii')],
    [data.kg < 1000 ? `${num(data.kg, 0)} kg` : `${num(data.kg / 1000)} t`, 'podniesione'],
    [num(data.streak, 0), `${plural(data.streak, 'tydzień', 'tygodnie', 'tygodni')} z rzędu`],
  ];
  const top = MUSCLE_IDS.filter((m) => data.load[m]).sort((a, b) => data.load[b]! - data.load[a]!).slice(0, 6);
  const most = data.load[top[0]] ?? 1;
  return (
    <div className="profile">
      <button className="link back" onClick={() => go('profil')}><Icon name="left" />Profil</button>
      <LevelHead login={login} level={data} />
      <section>
        <header className="sub"><h2>Ostatnie 4 tygodnie</h2></header>
        <dl className="figures">
          {figures.map(([v, l], i) => <div key={i}><dt>{l}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="body-split">
          <div>
            <Body sex={sex} level={(m) => level(data.load[m], WEEK_STEPS)} value={(m) => `${num(data.load[m] ?? 0)} ser./tydz.`} />
            <HeatLegend labels={['0', '1–4', '5–9', '10–14', '15+']} />
          </div>
          <div className="stack">
            <div>
              <h3>Najczęstsze partie, serie na tydzień</h3>
              {top.length ? (
                <ul className="mbars">
                  {top.map((m) => (
                    <li key={m}><span>{MUSCLES[m]}</span><i><s style={{ width: `${(data.load[m]! / most) * 100}%` }} /></i><b>{num(data.load[m]!)}</b></li>
                  ))}
                </ul>
              ) : <p className="none">Brak treningów</p>}
            </div>
            <div>
              <h3>Treningi w tygodniu</h3>
              <Weeks weeks={data.weeks} />
            </div>
          </div>
        </div>
      </section>
      <div className="split">
        <Bests title="Najlepsze wyniki" rows={data.best} />
        <Bests title="Ostatnie rekordy" rows={data.records} />
      </div>
      <section>
        <header className="sub"><h2>Progi</h2></header>
        <Ladders ladders={data.ladders} />
      </section>
      {children}
    </div>
  );
}

/** Kratka to trening, kolumna to tydzień. */
function Weeks({ weeks }: { weeks: Data['weeks'] }) {
  return (
    <ol className="weeks">
      {weeks.map(([w, n], i) => (
        <li key={w} aria-label={`Tydzień od ${dayMonth(w)}: ${n} ${plural(n, 'trening', 'treningi', 'treningów')}`} title={`od ${dayMonth(w)}: ${n}`}>
          <div>{Array.from({ length: n }, (_, k) => <i key={k} />)}</div>
          <span>{i % 4 === 3 ? (i === 11 ? 'teraz' : dayShort(w)) : ''}</span>
        </li>
      ))}
    </ol>
  );
}

function Bests({ title, rows }: { title: string; rows: Best[] }) {
  const today = todayIso();
  return (
    <section>
      <header className="sub"><h2>{title}</h2></header>
      {rows.length ? (
        <table className="bests">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th scope="row">{r.name}</th>
                <td><b>{setText({ ...r, warmup: false }, r.kind)}</b></td>
                <td>{daysBetween(r.date, today) < 300 ? dayShort(r.date) : dayYear(r.date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="none">Jeszcze nic</p>}
    </section>
  );
}
