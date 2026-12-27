import type { ReactNode } from 'react';
import { figure, type Sex } from '../data/bodies';
import { MUSCLE_IDS, MUSCLES, type Muscle } from '../data/muscles';
import { level, ticks, timeTicks, WEEK_STEPS, type Load, type Metric, type Point } from '../lib/calc';
import { dayShort, dayYear, monthShort, num, toDate } from '../lib/format';
import type { Exercise } from '../lib/types';

/** Kartka A4 w punktach. Kolory i kroje wpisane wprost, bo ten sam SVG idzie do PDF i PNG. */
export const A4 = { w: 595, h: 842 };
const C = { ink: '#17191c', ink2: '#535a62', ink3: '#69717a', line: '#dcdfe3', red: '#b32d22', body: '#e6e9eb' };
const HEAT = ['#c9ced4', '#e6b3ac', '#d58075', '#bd4538', '#84190f'];

export const FONTS = [
  ['RText', '/fonts/sans-400.ttf'],
  ['RBold', '/fonts/sans-600.ttf'],
  ['RCond', '/fonts/cond-700.ttf'],
] as const;

export type SheetPhoto = { href: string; date: string };
export type SheetData = {
  name: string;
  from: string;
  to: string;
  figures: [value: string, label: string][];
  charts: { ex: Exercise; metric: Metric; points: Point[] }[];
  load: Load;
  sex?: Sex | null;
  weights: Point[];
  photos: SheetPhoto[];
};

const T = ({ x, y, s, f = 'RText', c = C.ink, a = 'start', children }: { x: number; y: number; s: number; f?: string; c?: string; a?: 'start' | 'middle' | 'end'; children: ReactNode }) => (
  <text x={x} y={y} fontSize={s} fontFamily={f} fill={c} textAnchor={a}>{children}</text>
);

function LineChart({ x, y, w, h, points }: { x: number; y: number; w: number; h: number; points: Point[] }) {
  const L = 28;
  const B = 14;
  const pw = w - L - 6;
  const ph = h - B;
  const vals = points.map((p) => p.value);
  const yt = ticks(Math.min(...vals), Math.max(...vals), 3);
  const [lo, hi] = [yt[0], yt[yt.length - 1]];
  const [d0, d1] = [points[0].date, points[points.length - 1].date];
  const [t0, t1] = [+toDate(d0), +toDate(d1)];
  const px = (d: string) => x + L + (t1 === t0 ? pw / 2 : ((+toDate(d) - t0) / (t1 - t0)) * pw);
  const py = (v: number) => y + ph - ((v - lo) / (hi - lo)) * ph;
  const xt = t1 === t0 ? { kind: 'day', at: [d0] } : timeTicks(d0, d1, 6);
  const last = points[points.length - 1];
  return (
    <g>
      {yt.map((v) => (
        <g key={v}>
          <line x1={x + L} x2={x + w} y1={py(v)} y2={py(v)} stroke={C.line} strokeWidth={0.5} />
          <T x={x + L - 5} y={py(v) + 2.6} s={7.5} c={C.ink3} a="end">{num(v, 2)}</T>
        </g>
      ))}
      {xt.at.map((d) => (
        <T key={d} x={Math.min(px(d), x + w - 10)} y={y + h - 1} s={7.5} c={C.ink3} a="middle">
          {xt.kind === 'month' ? (d.slice(5, 7) === '01' ? d.slice(0, 4) : monthShort(d)) : dayShort(d)}
        </T>
      ))}
      <path d={points.map((p, i) => `${i ? 'L' : 'M'}${px(p.date).toFixed(2)} ${py(p.value).toFixed(2)}`).join('')} fill="none" stroke={C.red} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={px(last.date)} cy={py(last.value)} r={3} fill={C.red} stroke="#ffffff" strokeWidth={1.2} />
    </g>
  );
}

/** Przód i tył obok siebie, wyśrodkowane na cx. */
function Figure({ cx, y, h, load, sex }: { cx: number; y: number; h: number; load: Load; sex?: Sex | null }) {
  const body = figure(sex);
  const gap = h * 0.06;
  return (
    <g>
      {(['front', 'back'] as const).map((s) => {
        const [bx, by, bw, bh] = body[s].box.split(' ').map(Number);
        const k = h / bh;
        const x = s === 'front' ? cx - gap / 2 - bw * k : cx + gap / 2;
        return (
          <g key={s} transform={`translate(${x} ${y}) scale(${k}) translate(${-bx} ${-by})`}>
            <path d={body[s].outline} fill={C.body} />
            {body[s].inert.map((d, i) => <path key={i} d={d} fill="#d8dce0" />)}
            {(Object.entries(body[s].muscles) as [Muscle, string[]][]).map(([m, ps]) =>
              ps.map((d, i) => <path key={m + i} d={d} fill={HEAT[level(load[m], WEEK_STEPS)]} />),
            )}
          </g>
        );
      })}
    </g>
  );
}

function Bars({ x, y, w, load }: { x: number; y: number; w: number; load: Load }) {
  const rows = [...MUSCLE_IDS].filter((m) => load[m]).sort((a, b) => load[b]! - load[a]!).slice(0, 10);
  const max = Math.max(10, ...rows.map((m) => load[m]!));
  return (
    <g>
      {rows.map((m, i) => (
        <g key={m}>
          <T x={x} y={y + i * 15 + 6} s={8.5} c={C.ink2}>{MUSCLES[m]}</T>
          <rect x={x + 72} y={y + i * 15} width={((w - 100) * load[m]!) / max} height={6.5} fill={C.red} />
          <T x={x + w} y={y + i * 15 + 6.500} s={9} f="RCond" a="end">{num(load[m]!)}</T>
        </g>
      ))}
    </g>
  );
}

export function Sheet({ d }: { d: SheetData }) {
  const X = 38;
  const W = A4.w - X * 2;
  const col = (W - 26) / 2;
  const R = X + col + 26;
  const n = d.charts.length;
  const rows = Math.max(1, Math.ceil(n / 2));
  const top = 172;
  const mid = 476; // góra dolnej połowy
  const ch = (mid - top - 14) / rows;
  const cw = n === 1 ? W : col;
  const bottom = 796;
  const w = d.weights;
  const hasWeight = w.length > 1;
  const ph = d.photos;
  const load = Object.keys(d.load).length > 0;

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${A4.w} ${A4.h}`} width={A4.w} height={A4.h}>
      <rect x={0} y={0} width={A4.w} height={A4.h} fill="#ffffff" />
      <rect x={X} y={36} width={W} height={3} fill={C.ink} />
      <T x={X} y={72} s={29} f="RCond">{d.name || 'Raport treningowy'}</T>
      <T x={X + W} y={71} s={10.5} c={C.ink2} a="end">{dayYear(d.from)} – {dayYear(d.to)}</T>

      {d.figures.map(([v, l], i) => (
        <g key={l}>
          <T x={X + (W / d.figures.length) * i} y={120} s={32} f="RCond">{v}</T>
          <T x={X + (W / d.figures.length) * i} y={134} s={9.5} c={C.ink2}>{l}</T>
        </g>
      ))}
      <line x1={X} x2={X + W} y1={150} y2={150} stroke={C.line} strokeWidth={0.75} />

      {!n && <T x={A4.w / 2} y={(top + mid) / 2} s={11} c={C.ink3} a="middle">Brak treningów w tym okresie</T>}
      {d.charts.map((c, i) => {
        const x = i % 2 ? R : X;
        const y = top + Math.floor(i / 2) * ch;
        const last = c.points[c.points.length - 1].value;
        const diff = last - c.points[0].value;
        const wide = n === 3 && i === 2 ? W : cw;
        return (
          <g key={c.ex.id}>
            <T x={x} y={y + 8} s={12.5} f="RBold">{c.ex.name}</T>
            <T x={x} y={y + 20} s={8.5} c={C.ink3}>{c.metric.name}, {c.metric.unit}</T>
            <T x={x + wide} y={y + 10} s={17} f="RCond" a="end">{num(last)}</T>
            {c.points.length > 1 && <T x={x + wide} y={y + 21} s={8.5} c={C.ink2} a="end">{diff >= 0 ? '+' : '−'}{num(Math.abs(diff))}</T>}
            <LineChart x={x} y={y + 32} w={wide} h={ch - 32 - 20} points={c.points} />
          </g>
        );
      })}

      <line x1={X} x2={X + W} y1={mid - 8} y2={mid - 8} stroke={C.line} strokeWidth={0.75} />
      <T x={X} y={mid + 12} s={12.5} f="RBold">Partie</T>
      <T x={X} y={mid + 24} s={8.5} c={C.ink3}>Serie na tydzień</T>
      <Figure cx={X + col / 2} y={mid + 32} h={204} load={d.load} sex={d.sex} />
      {['0', '1–4', '5–9', '10–14', '15+'].map((l, i) => (
        <g key={l}>
          <rect x={X + 24 + i * 42} y={mid + 246} width={8} height={8} fill={HEAT[i]} />
          <T x={X + 35 + i * 42} y={mid + 253} s={8} c={C.ink2}>{l}</T>
        </g>
      ))}

      {ph.length > 0 ? (
        <g>
          {ph.map((p, i) => {
            const pw = ph.length === 1 ? 174 : (col - 8) / 2;
            const hh = (pw * 4) / 3;
            return (
              <g key={p.date + i}>
                <image href={p.href} x={R + i * (pw + 8)} y={mid + 5} width={pw} height={hh} preserveAspectRatio="none" />
                <T x={R + i * (pw + 8)} y={mid + hh + 17} s={8.5} c={C.ink2}>{dayYear(p.date)}</T>
              </g>
            );
          })}
          {hasWeight && ph.length === 2 && <WeightBlock x={R} y={mid + 196} w={col} h={bottom - mid - 196} points={w} />}
        </g>
      ) : (
        <g>
          {load && <Bars x={R} y={mid + 6} w={col} load={d.load} />}
          {hasWeight && <WeightBlock x={R} y={mid + 176} w={col} h={bottom - mid - 176} points={w} />}
        </g>
      )}
      {hasWeight && ph.length === 1 && <WeightBlock x={X} y={mid + 268} w={W} h={bottom - mid - 262} points={w} small />}

      <T x={X} y={820} s={8} c={C.ink3}>Sztanga</T>
      <T x={X + W} y={820} s={8} c={C.ink3} a="end">1RM: szacunek wg wzoru Epleya</T>
    </svg>
  );
}

function WeightBlock({ x, y, w, h, points, small }: { x: number; y: number; w: number; h: number; points: Point[]; small?: boolean }) {
  const last = points[points.length - 1].value;
  const diff = last - points[0].value;
  if (small)
    return (
      <g>
        <T x={x} y={y + 14} s={12.5} f="RBold">Waga</T>
        <T x={x} y={y + 34} s={17} f="RCond">{num(last)}</T>
        <T x={x} y={y + 45} s={8.5} c={C.ink2}>{diff >= 0 ? '+' : '−'}{num(Math.abs(diff))} kg</T>
        <LineChart x={x + 62} y={y + 8} w={w - 62} h={h - 8} points={points} />
      </g>
    );
  return (
    <g>
      <T x={x} y={y + 10} s={12.5} f="RBold">Waga</T>
      <T x={x + w} y={y + 11} s={17} f="RCond" a="end">{num(last)}</T>
      <T x={x + w} y={y + 22} s={8.5} c={C.ink2} a="end">{diff >= 0 ? '+' : '−'}{num(Math.abs(diff))} kg</T>
      <LineChart x={x} y={y + 32} w={w} h={h - 32} points={points} />
    </g>
  );
}
