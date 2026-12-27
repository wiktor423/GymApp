import { num } from '../lib/format';
import type { Goal, Ladder } from '../lib/xp';
import { Icon } from './ui';

const share = (v: number, from: number, to: number) => `${Math.max(0, Math.min(1, (v - from) / (to - from))) * 100}%`;

export function Goals({ goals }: { goals: Goal[] }) {
  return (
    <ul className="goals">
      {goals.map((g) => {
        const done = g.value >= g.goal;
        return (
          <li key={g.id} className={done ? 'done' : ''}>
            <b>{g.name}</b>
            <em>{done && <Icon name="check" />}+{g.xp} XP</em>
            <div className="segs"><i><s style={{ width: share(g.value, 0, g.goal) }} /></i></div>
            <span>{Math.min(g.value, g.goal)} / {g.goal} {g.unit}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Każdy odcinek paska to jeden próg. */
export function Ladders({ ladders }: { ladders: Ladder[] }) {
  return (
    <ul className="goals two">
      {ladders.map((l) => {
        const next = l.steps[l.done];
        const unit = l.unit && ` ${l.unit}`;
        return (
          <li key={l.id} className={next ? '' : 'done'}>
            <b>{l.name}</b>
            <em>{next ? `+${next[1]} XP` : <><Icon name="check" />komplet</>}</em>
            <div className="segs">
              {l.steps.map(([at], i) => (
                <i key={at} className={i < l.done ? 'won' : ''}><s style={{ width: i < l.done ? '100%' : i === l.done ? share(l.value, l.steps[i - 1]?.[0] ?? 0, at) : 0 }} /></i>
              ))}
            </div>
            <span>{num(l.value)}{next ? ` / ${num(next[0], 0)}` : ''}{unit}</span>
          </li>
        );
      })}
    </ul>
  );
}
