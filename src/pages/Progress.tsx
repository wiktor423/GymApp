import { useMemo, useState } from 'react';
import { Chart, Spark } from '../components/Chart';
import { Tabs } from '../components/ui';
import { e1rm, history, metricsFor, RANGES, rangeStart, series, work, type RangeId } from '../lib/calc';
import { dayYear, num, setText } from '../lib/format';
import { go, useStored } from '../lib/hooks';
import { useStore } from '../lib/store';
import type { Entry, Exercise, SetRow } from '../lib/types';

export function Progress({ arg }: { arg: string }) {
  const { state, exById } = useStore();
  const rows = useMemo(() => {
    const out: { ex: Exercise; hist: Entry[] }[] = [];
    for (const ex of state.exercises) {
      const hist = history(state, ex.id);
      if (hist.length) out.push({ ex, hist });
    }
    return out.sort((a, b) => b.hist.length - a.hist.length);
  }, [state]);

  if (!rows.length)
    return (
      <div className="empty">
        <h1>Postępy</h1>
        <p>Pojawią się po pierwszej zapisanej serii.</p>
        <button className="btn main" onClick={() => go('trening')}>Zapisz trening</button>
      </div>
    );
  const current = rows.find((r) => r.ex.id === exById.get(Number(arg))?.id) ?? rows[0];

  return (
    <div className="progress">
      <nav className="ex-list" aria-label="Ćwiczenia">
        {rows.map(({ ex, hist }) => {
          const m = metricsFor(ex, hist)[0];
          const p = series(hist, m);
          return (
            <a key={ex.id} href={`#/postepy/${ex.id}`} aria-current={ex.id === current.ex.id ? 'true' : undefined}>
              <span>{ex.name}</span>
              <Spark points={p.slice(-20)} />
              <b>{num(Math.max(...p.map((x) => x.value)), 0)}</b>
            </a>
          );
        })}
      </nav>
      <Detail key={current.ex.id} {...current} />
    </div>
  );
}

function Detail({ ex, hist }: { ex: Exercise; hist: Entry[] }) {
  const { records } = useStore();
  const metrics = metricsFor(ex, hist);
  const [mid, setMid] = useState(metrics[0].id);
  const [range, setRange] = useStored<RangeId>('range', '180');
  const [all, setAll] = useState(false);
  const metric = metrics.find((m) => m.id === mid)!;

  const from = rangeStart(range);
  const points = series(hist.filter((e) => e.date >= from), metric);
  const first = points[0]?.value ?? 0;
  const last = points[points.length - 1]?.value ?? 0;
  const diff = last - first;
  const sessions = [...hist].reverse();

  return (
    <section className="detail">
      <header>
        <h1>{ex.name}</h1>
        <div className="figure">
          <b>{points.length ? num(last) : '–'}</b>
          <span>{metric.unit}</span>
          {points.length > 1 && <em>{diff >= 0 ? '+' : '−'}{num(Math.abs(diff))} od {dayYear(points[0].date)}</em>}
        </div>
      </header>
      <div className="controls">
        {metrics.length > 1 && <Tabs label="Miara" value={mid} onChange={setMid} options={metrics} />}
        <Tabs label="Zakres" value={range} onChange={setRange} options={RANGES} />
      </div>
      {points.length ? (
        <Chart points={points} unit={metric.unit} bars={metric.bars} height={300} label={`${metric.name}: ${ex.name}`} />
      ) : (
        <p className="none tall">Brak treningów w tym okresie</p>
      )}
      <div className="split">
        <Records ex={ex} hist={hist} />
        <div>
          <h3>Historia</h3>
          <table className="hist">
            <tbody>
              {(all ? sessions : sessions.slice(0, 10)).map((e) => (
                <tr key={e.id}>
                  <th scope="row"><a href={`#/trening/${e.date}`}>{dayYear(e.date)}</a></th>
                  <td>
                    {work(e).map((s) => <span key={s.id} className={records.has(s.id) ? 'rec' : ''}>{setText(s, ex.kind)}</span>)}
                    {e.note && <p>{e.note}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!all && sessions.length > 10 && <button className="link" onClick={() => setAll(true)}>Pokaż wszystkie ({sessions.length})</button>}
        </div>
      </div>
    </section>
  );
}

function Records({ ex, hist }: { ex: Exercise; hist: Entry[] }) {
  const weighted = ex.kind !== 'time' && (ex.kind !== 'bodyweight' || hist.some((e) => work(e).some((s) => s.kg > 0)));
  const rows = useMemo(() => {
    // najlepszy ciężar na dokładnie tyle powtórzeń; pierwszy raz wygrywa przy remisie
    const best = new Map<number, { s: SetRow; date: string }>();
    for (const e of hist)
      for (const s of work(e)) {
        const b = best.get(s.reps);
        if (!b || s.kg > b.s.kg) best.set(s.reps, { s, date: e.date });
      }
    return [...best.values()].sort((a, b) => (weighted ? a.s.reps - b.s.reps : b.s.reps - a.s.reps)).slice(0, weighted ? 12 : 5);
  }, [hist, weighted]);

  return (
    <div>
      <h3>Rekordy</h3>
      <table className="recs">
        <thead>
          <tr>
            <th>{ex.kind === 'time' ? 'Czas' : 'Powt.'}</th>
            {weighted && <th>Ciężar</th>}
            {weighted && ex.kind !== 'bodyweight' && <th>1RM</th>}
            <th>Data</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ s, date }) => (
            <tr key={s.id}>
              <td>{s.reps}{ex.kind === 'time' && ' s'}</td>
              {weighted && <td><b>{num(s.kg, 2)}</b> kg</td>}
              {weighted && ex.kind !== 'bodyweight' && <td>{num(e1rm(s), 0)}</td>}
              <td>{dayYear(date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
