import { useEffect, useMemo, useState } from 'react';
import { Body, setsLabel } from '../components/Body';
import { Chart } from '../components/Chart';
import { Picker } from '../components/Picker';
import { Plates } from '../components/Plates';
import { Icon, Stepper } from '../components/ui';
import type { Muscle } from '../data/muscles';
import { DAY_STEPS, history, level, metricsFor, muscleLoad, series, work } from '../lib/calc';
import { addDays, ago, cap, clock, dayMonth, dayShort, monthYear, num, plural, setText, toDate, toIso, todayIso, weekday } from '../lib/format';
import { go } from '../lib/hooks';
import { useStore } from '../lib/store';
import type { Entry, Exercise, SetRow } from '../lib/types';

export function Training({ arg }: { arg: string }) {
  const { state, exById, addEntry } = useStore();
  const today = todayIso();
  const date = /^\d{4}-\d\d-\d\d$/.test(arg) ? arg : today;
  const entries = state.entries.filter((e) => e.date === date);
  const [active, setActive] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ muscle: Muscle | null } | null>(null);

  useEffect(() => setActive(null), [date]);
  const open = entries.find((e) => e.id === active) ?? (active === -1 ? undefined : entries[entries.length - 1]);

  const load = useMemo(() => muscleLoad(state.entries.filter((e) => e.date === date), state.exercises), [state, date]);
  const sets = entries.flatMap(work);
  const tonnage = sets.reduce((a, s) => a + s.kg * s.reps, 0);
  const goDay = (d: string) => go('trening', d === today ? undefined : d);

  const add = async (ex: Exercise) => {
    setPicker(null);
    const e = await addEntry(date, ex.id);
    if (e) setActive(e.id);
  };

  return (
    <div className="training">
      <section className="log">
        <header className="day">
          <div>
            <h1>{cap(dayMonth(date))}</h1>
            <p>{weekday(date)}{date === today ? ', dzisiaj' : ''}</p>
          </div>
          <div className="day-nav">
            {date !== today && <button className="btn" onClick={() => goDay(today)}>Dzisiaj</button>}
            <button className="ic" onClick={() => goDay(addDays(date, -1))} aria-label="Poprzedni dzień"><Icon name="left" /></button>
            <button className="ic" onClick={() => goDay(addDays(date, 1))} aria-label="Następny dzień"><Icon name="right" /></button>
          </div>
        </header>

        {entries.map((e, i) => {
          const ex = exById.get(e.exerciseId)!;
          return (
            <EntryCard
              key={e.id}
              entry={e}
              ex={ex}
              open={open?.id === e.id}
              above={entries[i - 1]}
              onToggle={() => setActive(open?.id === e.id ? -1 : e.id)}
            />
          );
        })}

        <div className="add">
          <button className={`btn big${entries.length ? '' : ' main'}`} onClick={() => setPicker({ muscle: null })}><Icon name="plus" />Dodaj ćwiczenie</button>
        </div>
        {!entries.length && <Repeat date={date} />}
      </section>

      <aside>
        <Body
          level={(m) => level(load[m], DAY_STEPS)}
          onPick={(muscle) => setPicker({ muscle })}
          value={(m) => setsLabel(load[m])}
          caption={sets.length ? `${sets.length} ${plural(sets.length, 'seria', 'serie', 'serii')} · ${num(tonnage, 0)} kg` : 'Kliknij partię, żeby dodać ćwiczenie'}
        />
        <Calendar date={date} onPick={goDay} />
      </aside>

      {picker && <Picker muscle={picker.muscle} taken={new Set(entries.map((e) => e.exerciseId))} onPick={add} onClose={() => setPicker(null)} />}
    </div>
  );
}

function EntryCard({ entry, ex, open, above, onToggle }: { entry: Entry; ex: Exercise; open: boolean; above?: Entry; onToggle: () => void }) {
  const { records } = useStore();
  return (
    <article className={`entry${open ? ' open' : ''}`}>
      <button className="entry-head" onClick={onToggle} aria-expanded={open}>
        <h2>{ex.name}</h2>
        {!open && (
          <span className="entry-sum">
            {entry.sets.length ? entry.sets.map((s) => (
              <span key={s.id} className={s.warmup ? 'dim' : records.has(s.id) ? 'rec' : ''}>{setText(s, ex.kind)}</span>
            )) : <span className="dim">bez serii</span>}
          </span>
        )}
      </button>
      {open && <Editor entry={entry} ex={ex} above={above} />}
    </article>
  );
}

function Editor({ entry, ex, above }: { entry: Entry; ex: Exercise; above?: Entry }) {
  const { state, records, addSet, updateSet, removeSet, removeEntry, patchEntry } = useStore();
  const hist = useMemo(() => history(state, ex.id), [state, ex.id]);
  const prev = [...hist].reverse().find((e) => e.date < entry.date);
  const lastSet = [...entry.sets].reverse().find((s) => !s.warmup) ?? (prev && work(prev)[0]);

  const [kg, setKg] = useState(lastSet?.kg ?? (ex.kind === 'barbell' ? state.settings.bar ?? 20 : ex.kind === 'bodyweight' || ex.kind === 'time' ? 0 : 10));
  const [reps, setReps] = useState(lastSet?.reps ?? (ex.kind === 'time' ? 60 : 8));
  const [warmup, setWarmup] = useState(false);
  const [editing, setEditing] = useState<SetRow | null>(null);
  const [note, setNote] = useState(entry.note);
  const [busy, setBusy] = useState(false);

  const metric = metricsFor(ex, hist)[0];
  const points = useMemo(() => series(hist, metric).slice(-20), [hist, metric]);
  const now = metric.of([{ kg, reps, warmup }]);
  const best = metric.of(work(entry));
  const ghost = !warmup && !editing && now > best && !hist.some((e) => e.date > entry.date) ? { date: entry.date, value: now } : null;
  const shown = ghost ? points.filter((p) => p.date !== entry.date) : points;

  const startEdit = (s: SetRow) => {
    setEditing(s);
    setKg(s.kg);
    setReps(s.reps);
    setWarmup(s.warmup);
  };
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const ok = editing ? await updateSet(editing.id, { kg, reps, warmup }) : await addSet(entry.id, { kg, reps, warmup });
    setBusy(false);
    if (ok) {
      setEditing(null);
      setWarmup(false);
    }
  };

  let n = 0;
  return (
    <div className="editor">
      <div className="editor-log">
        {prev && (
          <p className="prev">
            <span>{dayShort(prev.date)}</span> {work(prev).map((s) => setText(s, ex.kind)).join('  ·  ')}
          </p>
        )}
        {entry.sets.length > 0 && (
          <ol className="sets">
            {entry.sets.map((s) => (
              <li key={s.id} className={`${s.warmup ? 'warm' : ''}${editing?.id === s.id ? ' editing' : ''}`}>
                <button className="set" onClick={() => (editing?.id === s.id ? setEditing(null) : startEdit(s))} aria-label={`Edytuj serię ${setText(s, ex.kind)}`}>
                  <i>{s.warmup ? 'R' : ++n}</i>
                  <b>{setText(s, ex.kind)}</b>
                  {records.has(s.id) && <em className="tag">rekord</em>}
                </button>
                <button className="ic" onClick={() => { if (editing?.id === s.id) setEditing(null); void removeSet(entry.id, s); }} aria-label="Usuń serię"><Icon name="x" /></button>
              </li>
            ))}
          </ol>
        )}
        <div className="inputs">
          <Stepper label={ex.kind === 'bodyweight' ? 'Dociążenie' : 'Ciężar'} unit={ex.kind === 'bodyweight' ? '+kg' : 'kg'} value={kg} onChange={setKg} step={ex.kind === 'dumbbell' ? 2 : 2.5} min={0} max={1000} onEnter={save} />
          <Stepper label={ex.kind === 'time' ? 'Czas' : 'Powtórzenia'} unit={ex.kind === 'time' ? 's' : 'powt.'} value={reps} onChange={(v) => setReps(Math.round(v))} step={ex.kind === 'time' ? 5 : 1} min={1} max={3600} onEnter={save} />
          <button className="btn main big" onClick={save} disabled={busy}>{editing ? 'Popraw' : 'Zapisz serię'}</button>
        </div>
        <div className="under">
          <label className="check"><input type="checkbox" checked={warmup} onChange={(e) => setWarmup(e.target.checked)} />Rozgrzewka</label>
          {editing ? <button className="link" onClick={() => setEditing(null)}>Anuluj</button> : <Rest sets={entry.sets} />}
        </div>
        <input
          className="note"
          placeholder="Notatka"
          aria-label="Notatka"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== entry.note && void patchEntry(entry.id, { note })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      <div className="editor-side">
        {ex.kind === 'barbell' && <Plates kg={kg} />}
        {(shown.length > 0 || ghost) && (
          <div>
            <h3>{metric.name}, {metric.unit}</h3>
            <Chart points={shown} ghost={ghost} unit={metric.unit} height={170} label={`${metric.name}: ${ex.name}`} />
          </div>
        )}
      </div>
      <footer className="entry-foot">
        <button className="link" onClick={() => go('postepy', ex.id)}>Historia</button>
        {above && (
          <button className="link" onClick={async () => { await patchEntry(entry.id, { position: above.position - 0.001 }); }}>Wyżej</button>
        )}
        <button className="link" onClick={() => removeEntry(entry, ex.name)}>Usuń</button>
      </footer>
    </div>
  );
}

/** Czas od ostatniej serii; znika po kwadransie. */
function Rest({ sets }: { sets: SetRow[] }) {
  const last = Math.max(0, ...sets.map((s) => s.at));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [last]);
  const s = Math.max(0, (now - last) / 1000);
  return last && s < 900 ? <span className="rest">przerwa <b>{clock(s)}</b></span> : null;
}

function Repeat({ date }: { date: string }) {
  const { state, exById, addEntry } = useStore();
  const past = useMemo(() => {
    const days = new Map<string, Entry[]>();
    for (const e of state.entries) if (e.date < date && work(e).length) days.set(e.date, [...(days.get(e.date) ?? []), e]);
    const seen = new Set<string>();
    const out: [string, Entry[]][] = [];
    for (const [d, es] of [...days].reverse()) {
      const key = es.map((e) => e.exerciseId).sort().join();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([d, es]);
      if (out.length === 3) break;
    }
    return out;
  }, [state.entries, date]);
  if (!past.length) return null;
  const run = async (es: Entry[]) => {
    for (const e of es) await addEntry(date, e.exerciseId);
  };
  return (
    <div className="repeat">
      <h3>Powtórz trening</h3>
      {past.map(([d, es]) => (
        <button key={d} onClick={() => run(es)}>
          <b>{ago(d)}</b>
          <span>{es.map((e) => exById.get(e.exerciseId)!.name).join(', ')}</span>
        </button>
      ))}
    </div>
  );
}

function Calendar({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const { state } = useStore();
  const [month, setMonth] = useState(date.slice(0, 7));
  useEffect(() => setMonth(date.slice(0, 7)), [date]);
  const trained = useMemo(() => new Set(state.entries.filter((e) => work(e).length).map((e) => e.date)), [state.entries]);
  const first = toDate(`${month}-01`);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const shift = (n: number) => setMonth(toIso(new Date(first.getFullYear(), first.getMonth() + n, 1, 12)).slice(0, 7));
  const today = todayIso();
  return (
    <div className="cal">
      <header>
        <h3>{cap(monthYear(`${month}-01`))}</h3>
        <button className="ic" onClick={() => shift(-1)} aria-label="Poprzedni miesiąc"><Icon name="left" /></button>
        <button className="ic" onClick={() => shift(1)} aria-label="Następny miesiąc"><Icon name="right" /></button>
      </header>
      <div className="cal-grid">
        {['pn', 'wt', 'śr', 'cz', 'pt', 'so', 'nd'].map((d) => <span key={d}>{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <i key={i} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`;
          return (
            <button key={d} className={`${trained.has(d) ? 'did' : ''}${d === today ? ' today' : ''}`} aria-current={d === date ? 'date' : undefined} aria-label={`${dayMonth(d)}${trained.has(d) ? ', trening' : ''}`} onClick={() => onPick(d)}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
