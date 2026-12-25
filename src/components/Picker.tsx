import { useMemo, useState } from 'react';
import { MUSCLES, type Muscle } from '../data/muscles';
import { cap } from '../lib/format';
import { findBy, isExact } from '../lib/search';
import { useStore } from '../lib/store';
import { KIND_NAMES, type Exercise, type Kind } from '../lib/types';
import { Body } from './Body';
import { Dialog, Icon, Tabs } from './ui';

export function Picker({ taken, muscle, onPick, onClose }: {
  taken: Set<number>; muscle: Muscle | null; onPick: (ex: Exercise) => void; onClose: () => void;
}) {
  const { state } = useStore();
  const [q, setQ] = useState('');
  const [m, setM] = useState(muscle);
  const [edit, setEdit] = useState<Partial<Exercise> | null>(null);

  // najczęściej robione na górze
  const uses = useMemo(() => {
    const u = new Map<number, number>();
    for (const e of state.entries) u.set(e.exerciseId, (u.get(e.exerciseId) ?? 0) + 1);
    return u;
  }, [state.entries]);

  const list = state.exercises
    .map((e) => ({ ...e, by: findBy(e, q), exact: isExact(e, q) }))
    .filter((e) => (!e.hidden || q) && e.by !== null && (!m || e.primary.includes(m) || e.secondary.includes(m)))
    .sort((a, b) => Number(b.exact) - Number(a.exact) || (m ? Number(b.primary.includes(m)) - Number(a.primary.includes(m)) : 0) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.id - b.id);

  if (edit) return <ExerciseForm init={edit} onClose={() => setEdit(null)} onSaved={(ex) => { setEdit(null); if (!edit.id) onPick(ex); }} />;

  return (
    <Dialog title="Dodaj ćwiczenie" onClose={onClose} wide>
      <div className="picker">
        <Body level={(x) => (x === m ? 4 : 0)} selected={m} onPick={(x) => setM(x === m ? null : x)} caption="Wybierz partię" />
        <div className="picker-list">
          <input className="search" type="search" placeholder="Szukaj" aria-label="Szukaj" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul>
            {list.map((e) => (
              <li key={e.id} className={e.hidden ? 'dim' : ''}>
                <button className="pick" disabled={taken.has(e.id)} onClick={() => onPick(e)}>
                  <b>{e.name}</b>
                  <span>{taken.has(e.id) ? 'już dodane' : [e.by && cap(e.by), e.primary.map((x) => MUSCLES[x]).join(', ')].filter(Boolean).join(' · ')}</span>
                </button>
                <button className="link" onClick={() => setEdit(e)} aria-label={`Edytuj: ${e.name}`}>Edytuj</button>
              </li>
            ))}
            {!list.length && <li className="none">Brak wyników</li>}
          </ul>
          <button className="btn" onClick={() => setEdit({ name: q.trim(), primary: m ? [m] : [] })}><Icon name="plus" />Własne ćwiczenie</button>
        </div>
      </div>
    </Dialog>
  );
}

function ExerciseForm({ init, onClose, onSaved }: { init: Partial<Exercise>; onClose: () => void; onSaved: (e: Exercise) => void }) {
  const { saveExercise } = useStore();
  const [name, setName] = useState(init.name ?? '');
  const [kind, setKind] = useState<Kind>(init.kind ?? 'barbell');
  const [prim, setPrim] = useState<Muscle[]>(init.primary ?? []);
  const [sec, setSec] = useState<Muscle[]>(init.secondary ?? []);
  const [hidden, setHidden] = useState(init.hidden ?? false);

  // klik: główny, drugi klik: pomocniczy, trzeci: nic
  const cycle = (m: Muscle) => {
    if (prim.includes(m)) {
      setPrim(prim.filter((x) => x !== m));
      setSec([...sec, m]);
    } else if (sec.includes(m)) setSec(sec.filter((x) => x !== m));
    else setPrim([...prim, m]);
  };
  const save = async () => {
    const e = await saveExercise({ id: init.id, name, kind, primary: prim, secondary: sec, hidden });
    if (e) onSaved(e);
  };
  const names = (l: Muscle[]) => l.map((m) => MUSCLES[m]).join(', ') || '–';

  return (
    <Dialog title={init.id ? 'Edytuj ćwiczenie' : 'Nowe ćwiczenie'} onClose={onClose} wide>
      <form className="picker" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Body
          level={(m) => (prim.includes(m) ? 4 : sec.includes(m) ? 2 : 0)}
          onPick={cycle}
          value={(m) => (prim.includes(m) ? 'główny' : sec.includes(m) ? 'pomocniczy' : '')}
          caption="Zaznacz mięśnie"
        />
        <div className="form">
          <label className="field">Nazwa<input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="field">Rodzaj
            <Tabs label="Rodzaj" value={kind} onChange={setKind} options={(Object.keys(KIND_NAMES) as Kind[]).map((id) => ({ id, name: KIND_NAMES[id] }))} />
          </div>
          <dl className="pairs">
            <dt><i className="sw l4" />Główne</dt><dd>{names(prim)}</dd>
            <dt><i className="sw l2" />Pomocnicze</dt><dd>{names(sec)}</dd>
          </dl>
          {init.id && <label className="check"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />Ukryj na liście</label>}
          <footer>
            <button type="button" className="btn" onClick={onClose}>Wróć</button>
            <button className="btn main" disabled={!name.trim() || !prim.length}>Zapisz</button>
          </footer>
        </div>
      </form>
    </Dialog>
  );
}
