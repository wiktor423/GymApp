import { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs } from '../components/ui';
import { history, metricsFor, muscleLoad, RANGES, rangeStart, scaleLoad, series, work, type RangeId } from '../lib/calc';
import { daysBetween, dayYear, num, plural, todayIso } from '../lib/format';
import { useStored } from '../lib/hooks';
import { useStore } from '../lib/store';
import type { Exercise } from '../lib/types';
import { cropPhoto, savePdf, savePng } from '../report/export';
import { FONTS, Sheet, type SheetData, type SheetPhoto } from '../report/Sheet';

const faces = FONTS.map(([f, u]) => `@font-face{font-family:${f};src:url(${u})}`).join('');

/** Na start: sztanga przed resztą i każde ćwiczenie na inną partię. */
function defaults(options: Exercise[]) {
  const sorted = [...options].sort((a, b) => Number(b.kind === 'barbell') - Number(a.kind === 'barbell'));
  const distinct = sorted.filter((e, i) => sorted.findIndex((x) => x.primary[0] === e.primary[0]) === i);
  return [...new Set([...distinct, ...sorted])].slice(0, 4).map((e) => e.id);
}

export default function Report() {
  const { state, records, notify } = useStore();
  const [range, setRange] = useStored<RangeId>('rrange', '90');
  const [picked, setPicked] = useStored<number[] | null>('rex', null);
  const [photoIds, setPhotoIds] = useState<number[]>([]);
  const [photos, setPhotos] = useState<SheetPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  const today = todayIso();
  const start = rangeStart(range);
  const entries = useMemo(
    () => state.entries.filter((e) => e.date >= start && e.date <= today && work(e).length),
    [state.entries, start, today],
  );

  const options = useMemo(() => {
    const n = new Map<number, number>();
    for (const e of entries) n.set(e.exerciseId, (n.get(e.exerciseId) ?? 0) + 1);
    return state.exercises.filter((e) => n.has(e.id)).sort((a, b) => n.get(b.id)! - n.get(a.id)! || a.id - b.id);
  }, [entries, state.exercises]);
  const valid = picked?.filter((id) => options.some((o) => o.id === id));
  const chosen = valid?.length ? valid : defaults(options);

  useEffect(() => {
    let live = true;
    const list = state.photos.filter((p) => photoIds.includes(p.id));
    Promise.all(list.map(async (p) => ({ href: await cropPhoto(`/photos/${p.file}`), date: p.date }))).then(
      (r) => live && setPhotos(r),
      () => live && notify('Nie udało się wczytać zdjęcia', { error: true }),
    );
    return () => { live = false; };
  }, [photoIds, state.photos, notify]);

  const data: SheetData = useMemo(() => {
    const from = range === 'all' ? (entries[0]?.date ?? today) : start;
    const sets = entries.flatMap(work);
    const days = new Set(entries.map((e) => e.date)).size;
    const tons = sets.reduce((a, s) => a + s.kg * s.reps, 0) / 1000;
    const recs = sets.filter((s) => records.has(s.id)).length;
    const weeks = Math.max(1, (daysBetween(from, today) + 1) / 7);
    return {
      name: state.settings.name ?? '',
      from,
      to: today,
      figures: [
        [num(days), plural(days, 'trening', 'treningi', 'treningów')],
        [num(sets.length), plural(sets.length, 'seria', 'serie', 'serii')],
        [num(tons, tons < 100 ? 1 : 0), 'ton łącznie'],
        [num(recs), plural(recs, 'rekord', 'rekordy', 'rekordów')],
      ],
      charts: chosen.map((id) => {
        const ex = state.exercises.find((e) => e.id === id)!;
        const hist = history(state, id).filter((e) => e.date >= start && e.date <= today);
        const metric = metricsFor(ex, hist)[0];
        return { ex, metric, points: series(hist, metric) };
      }),
      load: scaleLoad(muscleLoad(entries, state.exercises), 1 / weeks),
      sex: state.settings.sex,
      weights: state.weights.filter((w) => w.date >= start && w.date <= today).map((w) => ({ date: w.date, value: w.kg })),
      photos,
    };
    // eslint-disable-next-line
  }, [state, entries, records, photos, chosen.join(), start, today, range]);

  const toggleEx = (id: number) => {
    if (chosen.includes(id)) setPicked(chosen.length > 1 ? chosen.filter((x) => x !== id) : chosen);
    else setPicked([...chosen, id].slice(-4));
  };
  const save = async (fn: typeof savePdf) => {
    setBusy(true);
    try {
      await fn(sheet.current!.querySelector('svg')!, `raport-${today}`);
    } catch (e) {
      console.error(e);
      notify('Nie udało się zapisać pliku', { error: true });
    }
    setBusy(false);
  };

  return (
    <div className="report">
      <style>{faces}</style>
      <div className="report-form">
        <h1>Raport</h1>
        <fieldset><legend>Okres</legend><Tabs label="Okres" value={range} onChange={setRange} options={RANGES} /></fieldset>
        {options.length > 0 && (
          <fieldset>
            <legend>Ćwiczenia (do 4)</legend>
            <div className="report-ex">
              {options.map((e) => (
                <label key={e.id} className="check"><input type="checkbox" checked={chosen.includes(e.id)} onChange={() => toggleEx(e.id)} />{e.name}</label>
              ))}
            </div>
          </fieldset>
        )}
        {state.photos.length > 0 && (
          <fieldset>
            <legend>Zdjęcia (do 2)</legend>
            <div className="report-ph">
              {[...state.photos].reverse().map((p) => (
                <button key={p.id} aria-pressed={photoIds.includes(p.id)} aria-label={`Zdjęcie, ${dayYear(p.date)}`} onClick={() => setPhotoIds(photoIds.includes(p.id) ? photoIds.filter((x) => x !== p.id) : [...photoIds, p.id].slice(-2))}>
                  <img src={`/photos/s-${p.file}`} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="row">
          <button className="btn main" disabled={busy} onClick={() => save(savePdf)}>Pobierz PDF</button>
          <button className="btn" disabled={busy} onClick={() => save(savePng)}>PNG</button>
        </div>
      </div>
      <div className="sheet" ref={sheet}><Sheet d={data} /></div>
    </div>
  );
}
