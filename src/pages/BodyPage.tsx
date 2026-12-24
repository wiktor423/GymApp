import { useMemo, useState } from 'react';
import { Body, HeatLegend } from '../components/Body';
import { Chart } from '../components/Chart';
import { Icon, Tabs } from '../components/ui';
import { MUSCLE_IDS, MUSCLES, type Muscle } from '../data/muscles';
import { level, muscleLoad, RANGES, rangeStart, scaleLoad, WEEK_STEPS, work, type RangeId } from '../lib/calc';
import { addDays, ago, dayYear, num, parseNum, todayIso } from '../lib/format';
import { useStored } from '../lib/hooks';
import { useStore } from '../lib/store';

const SPANS = [
  { id: '7', name: '7 dni' },
  { id: '28', name: '4 tyg.' },
  { id: '84', name: '12 tyg.' },
] as const;
type Span = (typeof SPANS)[number]['id'];

export function BodyPage() {
  const { state, exById } = useStore();
  const [span, setSpan] = useStored<Span>('span', '7');
  const [sel, setSel] = useState<Muscle | null>(null);

  const inRange = useMemo(() => {
    const from = addDays(todayIso(), -Number(span) + 1);
    return state.entries.filter((e) => e.date >= from && e.date <= todayIso());
  }, [state.entries, span]);
  const load = useMemo(() => scaleLoad(muscleLoad(inRange, state.exercises), 7 / Number(span)), [inRange, state.exercises, span]);
  const order = [...MUSCLE_IDS].sort((a, b) => (load[b] ?? 0) - (load[a] ?? 0));
  const top = Math.max(20, ...Object.values(load));

  const detail = useMemo(() => {
    if (!sel) return null;
    const by = new Map<number, number>();
    for (const e of inRange) {
      const ex = exById.get(e.exerciseId)!;
      if (ex.primary.includes(sel) || ex.secondary.includes(sel)) by.set(ex.id, (by.get(ex.id) ?? 0) + work(e).length);
    }
    const last = [...state.entries].reverse().find((e) => e.date <= todayIso() && work(e).length && exById.get(e.exerciseId)!.primary.includes(sel));
    return { last: last?.date, list: [...by].filter(([, n]) => n).sort((a, b) => b[1] - a[1]) };
  }, [sel, inRange, exById, state.entries]);

  return (
    <div className="bodypage">
      <section>
        <header className="head">
          <h1>Partie</h1>
          <Tabs label="Okres" value={span} onChange={setSpan} options={SPANS} />
        </header>
        <div className="body-split">
          <div>
            <Body level={(m) => level(load[m], WEEK_STEPS)} selected={sel} onPick={(m) => setSel(m === sel ? null : m)} value={(m) => `${num(load[m] ?? 0)} ser./tydz.`} />
            <HeatLegend labels={['0', '1–4', '5–9', '10–14', '15+']} />
          </div>
          <div>
            <h3>Serie na tydzień</h3>
            <ul className="mbars">
              {order.map((m) => (
                <li key={m}>
                  <button aria-pressed={m === sel} onClick={() => setSel(m === sel ? null : m)}>
                    <span>{MUSCLES[m]}</span>
                    <i><s style={{ width: `${((load[m] ?? 0) / top) * 100}%` }} /></i>
                    <b>{num(load[m] ?? 0)}</b>
                  </button>
                  {m === sel && detail && (
                    <div className="mdetail">
                      <p>{detail.last ? `Ostatnio ${ago(detail.last)}` : 'Jeszcze nie trenowane'}</p>
                      {detail.list.map(([id, n]) => <a key={id} href={`#/postepy/${id}`}>{exById.get(id)!.name}<span>{n} ser.</span></a>)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <WeightSection />
    </div>
  );
}

function WeightSection() {
  const { state, setWeight } = useStore();
  const [range, setRange] = useStored<RangeId>('wrange', '180');
  const [date, setDate] = useState(todayIso);
  const [text, setText] = useState('');
  const w = state.weights;
  const last = w[w.length - 1];
  const from = rangeStart(range);
  const points = w.filter((x) => x.date >= from).map((x) => ({ date: x.date, value: x.kg }));
  const save = async () => {
    if (await setWeight(date, parseNum(text) || 0)) {
      setText('');
      setDate(todayIso());
    }
  };
  return (
    <section className="weight">
      <header className="head">
        <h1>Waga</h1>
        {points.length > 0 && <Tabs label="Zakres" value={range} onChange={setRange} options={RANGES} />}
      </header>
      <form className="weight-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="field short">kg<input inputMode="decimal" required placeholder={last ? num(last.kg) : ''} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="field">Data<input type="date" required max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <button className="btn main">Zapisz</button>
      </form>
      {points.length > 0 && <Chart points={points} unit="kg" height={220} label="Waga ciała" />}
      {w.length > 0 && (
        <ul className="wlist">
          {[...w].reverse().slice(0, 6).map((x) => (
            <li key={x.date}>
              <span>{dayYear(x.date)}</span><b>{num(x.kg)} kg</b>
              <button className="ic" aria-label={`Usuń pomiar ${dayYear(x.date)}`} onClick={() => setWeight(x.date, null)}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
