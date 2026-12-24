import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react';
import { DAY_SETS, level, setsPerDay, yearWeeks } from '../lib/calc';
import { addDays, daysBetween, dayMonth, dayYear, monthShort, plural, todayIso } from '../lib/format';
import { useStore } from '../lib/store';
import { HeatLegend } from './Body';
import { Icon } from './ui';

const LEGEND = ['0', ...DAY_SETS.map((s, i) => `${i ? DAY_SETS[i - 1] : 1}–${s - 1}`), `${DAY_SETS[DAY_SETS.length - 1]}+`];
const MOVES: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
const setsText = (n: number) => (n ? `${n} ${plural(n, 'seria', 'serie', 'serii')}` : 'bez treningu');

/** Rok treningów: kolumna to tydzień, kratka to dzień, kolor to liczba serii roboczych. */
export function YearGrid({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const { state } = useStore();
  const today = todayIso();
  const [back, setBack] = useState(0);
  const [tip, setTip] = useState<{ d: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);

  const perDay = useMemo(() => setsPerDay(state.entries), [state.entries]);
  const weeks = useMemo(() => yearWeeks(today, back), [today, back]);
  const from = weeks[0];
  const to = back ? addDays(weeks[weeks.length - 1], 6) : today;
  const count = [...perDay.keys()].filter((d) => d >= from && d <= to).length;
  const older = [...perDay.keys()].some((d) => d < from);

  // wybrany dzień ma być widoczny, także sprzed ponad roku
  useEffect(() => {
    const first = yearWeeks(today, 0)[0];
    setBack(date < first ? Math.ceil(daysBetween(date, first) / 364) : 0);
  }, [date, today]);

  // na wąskim ekranie siatka się przewija; najnowsze tygodnie są po prawej
  useLayoutEffect(() => {
    scroll.current!.scrollLeft = scroll.current!.scrollWidth;
  }, [back]);

  const show = (e: SyntheticEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-d]');
    if (!el) return setTip(null);
    const a = el.getBoundingClientRect();
    const b = box.current!.getBoundingClientRect();
    setTip({ d: el.dataset.d!, x: Math.max(64, Math.min(b.width - 64, a.left - b.left + a.width / 2)), y: a.top - b.top });
  };
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const d = (e.target as HTMLElement).dataset.d;
    if (!d || !(e.key in MOVES)) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-d="${addDays(d, MOVES[e.key])}"]`)?.focus();
  };

  const tab = date >= from && date <= to ? date : to;
  return (
    <section className="year" ref={box} aria-label="Treningi w roku">
      <header>
        <h3>{count} {plural(count, 'trening', 'treningi', 'treningów')}</h3>
        <span>{dayYear(from)} – {dayYear(to)}</span>
        {(older || back > 0) && (
          <div>
            <button className="ic" disabled={!older} onClick={() => setBack(back + 1)} aria-label="Poprzedni rok"><Icon name="left" /></button>
            <button className="ic" disabled={!back} onClick={() => setBack(back - 1)} aria-label="Następny rok"><Icon name="right" /></button>
          </div>
        )}
      </header>
      <div className="year-scroll" ref={scroll} onScroll={() => setTip(null)}>
        <div
          className="year-grid"
          style={{ '--weeks': weeks.length } as CSSProperties}
          onPointerOver={(e) => e.pointerType === 'mouse' && show(e)}
          onPointerLeave={() => setTip(null)}
          onFocus={(e) => e.target.matches(':focus-visible') && show(e)}
          onBlur={() => setTip(null)}
          onKeyDown={move}
        >
          {['pn', 'śr', 'pt'].map((n, i) => <span key={n} className="wd" style={{ gridRow: 2 + i * 2 }}>{n}</span>)}
          {weeks.map((w, i) => {
            const first = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(w, k)).find((d) => d.endsWith('-01'));
            const name = first ?? (i === 0 && Number(w.slice(8)) < 15 ? w : null);
            return name && i < weeks.length - 1 && <span key={w} style={{ gridRow: 1, gridColumn: `${i + 2} / span 2` }}>{monthShort(name)}</span>;
          })}
          {weeks.flatMap((w, i) =>
            [0, 1, 2, 3, 4, 5, 6].map((k) => {
              const d = addDays(w, k);
              if (d > to) return null;
              const n = perDay.get(d) ?? 0;
              return (
                <button
                  key={d}
                  data-d={d}
                  className={`l${level(n, DAY_SETS)}`}
                  style={{ gridRow: k + 2, gridColumn: i + 2 }}
                  tabIndex={d === tab ? 0 : -1}
                  aria-current={d === date ? 'date' : undefined}
                  aria-label={`${dayMonth(d)}, ${setsText(n)}`}
                  onClick={() => onPick(d)}
                />
              );
            }),
          )}
        </div>
      </div>
      <footer>Serie dziennie <HeatLegend labels={LEGEND} /></footer>
      {tip && (
        <div className="tip" style={{ left: tip.x, top: tip.y - 54 }}>
          <b>{setsText(perDay.get(tip.d) ?? 0)}</b>
          <span>{dayYear(tip.d)}</span>
        </div>
      )}
    </section>
  );
}
