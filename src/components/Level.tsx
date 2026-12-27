import { num } from '../lib/format';
import type { Level } from '../lib/xp';

// kolory talerzy: 5, 10, 15, 20 i 25 kg
const plate = (level: number) => (level >= 20 ? 'p25' : level >= 15 ? 'p20' : level >= 10 ? 'p15' : level >= 5 ? 'p10' : 'p5');

/** Poziom jako talerz widziany z przodu. */
export const Plate = ({ level, size }: { level: number; size: number }) => (
  <svg className="plate" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Poziom ${level}`}>
    <circle className={plate(level)} cx="50" cy="50" r="49" />
    <circle className="groove" cx="50" cy="50" r="41" />
    <circle className="hub" cx="50" cy="50" r="30" />
    <text x="50" y="50" dy=".35em" textAnchor="middle">{level}</text>
  </svg>
);

export function LevelHead({ login, level }: { login: string; level: Level }) {
  const { from, to, xp } = level;
  return (
    <header className="level">
      <Plate level={level.level} size={104} />
      <div>
        <h1>{login}</h1>
        <div className="xp"><i style={{ width: `${((xp - from) / (to - from)) * 100}%` }} /></div>
        <p><b>{num(xp, 0)} XP</b><span>{num(to - xp, 0)} do poziomu {level.level + 1}</span></p>
      </div>
    </header>
  );
}
