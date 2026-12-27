import { useState } from 'react';
import { figure, type Sex } from '../data/bodies';
import { MUSCLES, type Muscle } from '../data/muscles';
import { num } from '../lib/format';
import { useStore } from '../lib/store';

type Props = {
  level: (m: Muscle) => number;
  onPick?: (m: Muscle) => void;
  selected?: Muscle | null;
  /** Wartość pokazywana obok nazwy po najechaniu. */
  value?: (m: Muscle) => string;
  caption?: string;
  /** Sylwetka; bez podania: z profilu zalogowanej osoby. */
  sex?: Sex | null;
};

export function Body({ level, onPick, selected, value, caption = '', sex }: Props) {
  const own = useStore().state.settings.sex;
  const body = figure(sex === undefined ? own : sex);
  const [hover, setHover] = useState<Muscle | null>(null);
  const shown = hover ?? selected ?? null;

  const side = (key: 'front' | 'back') => {
    const b = body[key];
    return (
      <svg viewBox={b.box} role="group" aria-label={key === 'front' ? 'Przód' : 'Tył'}>
        <path className="body-base" d={b.outline} />
        {b.inert.map((d, i) => <path key={i} className="body-inert" d={d} />)}
        {(Object.entries(b.muscles) as [Muscle, string[]][]).map(([m, paths]) => (
          <g
            key={m}
            className={`muscle l${level(m)}${selected === m ? ' on' : ''}${hover === m ? ' hov' : ''}`}
            onPointerEnter={() => setHover(m)}
            onPointerLeave={() => setHover(null)}
            {...(onPick && {
              role: 'button',
              tabIndex: 0,
              'aria-label': MUSCLES[m],
              'aria-pressed': selected === m,
              onClick: () => onPick(m),
              onFocus: () => setHover(m),
              onBlur: () => setHover(null),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(m);
                }
              },
            })}
          >
            {paths.map((d, i) => <path key={i} d={d} />)}
          </g>
        ))}
      </svg>
    );
  };

  return (
    <figure className={`body${onPick ? ' pickable' : ''}`}>
      <div className="body-sides">
        {side('front')}
        {side('back')}
      </div>
      <figcaption>
        {shown ? <><b>{MUSCLES[shown]}</b>{value && <span>{value(shown)}</span>}</> : caption}
      </figcaption>
    </figure>
  );
}

export const setsLabel = (v: number | undefined) => `${num(v ?? 0)} ser.`;

export function HeatLegend({ labels }: { labels: string[] }) {
  return (
    <ol className="heat" aria-label="Skala">
      {labels.map((l, i) => <li key={l}><i className={`l${i}`} />{l}</li>)}
    </ol>
  );
}
