import { num } from '../lib/format';
import type { ReactNode } from 'react';
import type { Level } from '../lib/xp';

/** Od którego poziomu jest który talerz; kolory jak na pomoście, dwa ostatnie to nagroda za wytrwałość. */
const TIERS = [1, 5, 10, 15, 20, 25, 30];
const tierOf = (level: number) => TIERS.findLastIndex((t) => level >= t);

const Disc = ({ tier }: { tier: number }) => (
  <>
    <circle className={`t${tier}`} cx="50" cy="50" r="40" />
    <circle className="groove" cx="50" cy="50" r="33" />
    <circle className="hub" cx="50" cy="50" r="24.5" />
  </>
);

/** Poziom jako talerz widziany z przodu. Obwódka pokazuje, ile poziomów tego koloru już za nami. */
export function Plate({ level, size }: { level: number; size: number }) {
  const tier = tierOf(level);
  const count = tier ? 5 : 4;
  const lit = Math.min(count, level - TIERS[tier] + 1);
  return (
    <svg className="plate" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`Poziom ${level}`}>
      {Array.from({ length: count }, (_, i) => (
        <circle
          key={i} className={i < lit ? 'arc lit' : 'arc'} cx="50" cy="50" r="47" pathLength={count * 20}
          strokeDasharray={`18 ${count * 20 - 18}`} strokeDashoffset={-i * 20 - 1} transform="rotate(-90 50 50)"
        />
      ))}
      <Disc tier={tier} />
      <text x="50" y="50" dy=".35em" textAnchor="middle">{level}</text>
    </svg>
  );
}

/** Zdobyte talerze w kolorze, następne jako obrys. */
function Collection({ level }: { level: number }) {
  const tier = tierOf(level);
  return (
    <ol className="collection" aria-label="Talerze">
      {TIERS.map((from, i) => (
        <li key={from} className={i === tier ? 'now' : ''} aria-label={`Od poziomu ${from}${i <= tier ? ', zdobyty' : ''}`}>
          <svg className={`plate${i <= tier ? '' : ' locked'}`} viewBox="8 8 84 84" width="34" height="34" aria-hidden><Disc tier={i} /></svg>
          <span>{from}</span>
        </li>
      ))}
    </ol>
  );
}

export function LevelHead({ login, level, children }: { login: string; level: Level; children?: ReactNode }) {
  const { from, to, xp } = level;
  return (
    <header className="level">
      <Plate level={level.level} size={116} />
      <div>
        <div className="who"><h1>{login}</h1>{children}</div>
        <div className="xp"><i style={{ width: `${((xp - from) / (to - from)) * 100}%` }} /></div>
        <p><b>{num(xp, 0)} XP</b><span>{num(to - xp, 0)} do poziomu {level.level + 1}</span></p>
      </div>
      <Collection level={level.level} />
    </header>
  );
}
