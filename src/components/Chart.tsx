import { useId, useState } from 'react';
import { ticks, timeTicks, type Point } from '../lib/calc';
import { dayShort, dayYear, monthShort, num, toDate } from '../lib/format';
import { useWidth } from '../lib/hooks';

type Props = {
  points: Point[];
  unit: string;
  height?: number;
  bars?: boolean;
  /** Punkt „na próbę”: co pokaże wykres po zapisaniu wpisywanej serii. */
  ghost?: Point | null;
  label: string;
};

export function Chart({ points, unit, height = 240, bars, ghost, label }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hov, setHov] = useState<number | null>(null);
  const clip = useId();

  const all = ghost ? [...points, ghost] : points;
  const M = { t: 22, r: 14, b: 24, l: 46 };
  const w = Math.max(0, width - M.l - M.r);
  const h = height - M.t - M.b;

  const body = () => {
    const vals = all.map((p) => p.value);
    const yt = ticks(bars ? 0 : Math.min(...vals), Math.max(...vals), height < 180 ? 2 : 4);
    const [y0, y1] = [yt[0], yt[yt.length - 1]];
    const from = all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date);
    const to = all.reduce((a, p) => (p.date > a ? p.date : a), all[0].date);
    const [t0, t1] = [+toDate(from), +toDate(to)];
    const inset = bars ? 10 : 6;
    const x = (d: string) => M.l + (t1 === t0 ? w / 2 : inset + ((+toDate(d) - t0) / (t1 - t0)) * (w - inset * 2));
    const y = (v: number) => M.t + h - ((v - y0) / (y1 - y0)) * h;
    const xt = t1 === t0 ? { kind: 'day' as const, at: [from] } : timeTicks(from, to, Math.max(2, Math.floor(w / 72)));
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
    const last = points.length - 1;
    const gap = points.length > 1 ? Math.min(...points.slice(1).map((p, i) => x(p.date) - x(points[i].date))) : 24;
    const bw = Math.max(2, Math.min(18, gap - 2));
    const i = hov !== null && hov <= last ? hov : null;

    const move = (e: React.PointerEvent<SVGSVGElement>) => {
      if (!points.length) return;
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      let n = 0;
      points.forEach((p, k) => {
        if (Math.abs(x(p.date) - px) < Math.abs(x(points[n].date) - px)) n = k;
      });
      setHov(n);
    };

    return (
      <>
        <svg width={width} height={height} role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHov(null)}>
          {yt.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.l} x2={width - M.r} y1={y(v)} y2={y(v)} />
              <text className="tick" x={M.l - 8} y={y(v) + 4} textAnchor="end">{num(v, 2)}</text>
            </g>
          ))}
          {xt.at.map((d, k) => (
            <text key={d} className="tick" x={x(d)} y={height - 6} textAnchor={k === 0 && xt.at.length > 1 && x(d) < M.l + 24 ? 'start' : x(d) > width - 32 ? 'end' : 'middle'}>
              {xt.kind === 'month' ? (d.slice(5, 7) === '01' ? d.slice(0, 4) : monthShort(d)) : dayShort(d)}
            </text>
          ))}
          {i !== null && !bars && <line className="cross" x1={x(points[i].date)} x2={x(points[i].date)} y1={M.t} y2={M.t + h} />}
          {bars ? (
            <>
              <clipPath id={clip}><rect x={0} y={0} width={width} height={M.t + h} /></clipPath>
              <g clipPath={`url(#${clip})`}>
                {points.map((p, k) => (
                  <rect key={p.date} className={`bar${k === i ? ' hot' : ''}`} x={x(p.date) - bw / 2} width={bw} y={y(p.value)} height={y(y0) - y(p.value) + 4} rx={Math.min(4, bw / 2)} />
                ))}
              </g>
            </>
          ) : (
            <>
              <path className="line" d={path} />
              {ghost && last >= 0 && points[last].date !== ghost.date && (
                <line className="ghost-line" x1={x(points[last].date)} y1={y(points[last].value)} x2={x(ghost.date)} y2={y(ghost.value)} />
              )}
              {points.map((p, k) =>
                k === last || k === i || w / points.length > 16 ? (
                  <circle key={p.date} className="dot" cx={x(p.date)} cy={y(p.value)} r={k === last || k === i ? 5 : 3.5} />
                ) : null,
              )}
              {ghost && <circle className="ghost" cx={x(ghost.date)} cy={y(ghost.value)} r={5} />}
            </>
          )}
          {last >= 0 && !ghost && i === null && !bars && (
            <text className="end" x={Math.min(x(points[last].date) + 6, width - 4)} y={y(points[last].value) + (last > 0 && points[last - 1].value > points[last].value && y(points[last].value) + 24 < M.t + h ? 21 : -11)} textAnchor="end">
              {num(points[last].value)}
            </text>
          )}
          {ghost && (
            <text className="end" x={Math.min(x(ghost.date) + 6, width - 4)} y={y(ghost.value) - 11} textAnchor="end">{num(ghost.value)}</text>
          )}
        </svg>
        {i !== null && (
          <div className="tip" style={{ left: Math.max(60, Math.min(width - 60, x(points[i].date))), top: Math.max(0, y(points[i].value) - 58) }}>
            <b>{num(points[i].value)} {unit}</b>
            <span>{dayYear(points[i].date)}</span>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {width > 0 && all.length > 0 && body()}
    </div>
  );
}

export function Spark({ points }: { points: Point[] }) {
  const W = 72;
  const H = 22;
  if (points.length < 2) return <svg className="spark" width={W} height={H} aria-hidden />;
  const v = points.map((p) => p.value);
  const lo = Math.min(...v);
  const span = Math.max(...v) - lo || 1;
  const t0 = +toDate(points[0].date);
  const t = +toDate(points[points.length - 1].date) - t0 || 1;
  const xy = points.map((p) => [3 + ((+toDate(p.date) - t0) / t) * (W - 6), H - 4 - ((p.value - lo) / span) * (H - 8)]);
  const [ex, ey] = xy[xy.length - 1];
  return (
    <svg className="spark" width={W} height={H} aria-hidden>
      <path d={xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('')} />
      <circle cx={ex} cy={ey} r={2.5} />
    </svg>
  );
}
