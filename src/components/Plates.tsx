import { DEFAULT_PLATES, platesFor } from '../lib/calc';
import { num } from '../lib/format';
import { useStore } from '../lib/store';

// Kolory jak na zawodach IPF, przygaszone; rozmiary w proporcji do prawdziwych krążków.
const LOOK: Record<string, [cls: string, h: number, w: number]> = {
  25: ['p25', 92, 15],
  20: ['p20', 92, 13],
  15: ['p15', 80, 12],
  10: ['p10', 66, 11],
  5: ['p5', 48, 9],
  2.5: ['p2', 38, 7],
  1.25: ['p1', 30, 6],
};
const look = (p: number) => LOOK[p] ?? (p > 25 ? ['p25', 92, 18] : ['p2', Math.max(26, 30 + p * 2.6), 8]);

export function Plates({ kg }: { kg: number }) {
  const { state } = useStore();
  const bar = state.settings.bar ?? 20;
  const { plates, rest } = platesFor(kg, bar, state.settings.plates ?? DEFAULT_PLATES);
  const under = kg < bar;
  let x = 66;
  const drawn = plates.map((p) => {
    const [cls, h, w] = look(p);
    const at = x;
    x += w + 1.5;
    return <rect key={at} className={cls} x={at} y={50 - h / 2} width={w} height={h} rx={2} />;
  });
  const counts = [...new Set(plates)].map((p) => {
    const n = plates.filter((q) => q === p).length;
    return n > 1 ? `${n}×${num(p, 2)}` : num(p, 2);
  });
  const text = under ? `gryf waży ${num(bar)} kg` : plates.length ? `na stronę ${counts.join(' + ')}` : 'sam gryf';
  return (
    <figure className="plates">
      <svg viewBox="0 0 240 100" aria-hidden>
        <rect className="steel" x={0} y={47.5} width={56} height={5} />
        <rect className="steel" x={56} y={39} width={8} height={22} rx={1.5} />
        <rect className="steel" x={64} y={45.500} width={Math.max(150, x - 40)} height={9} rx={1.5} />
        {drawn}
        {plates.length > 0 && <rect className="collar" x={x + 1} y={40} width={8} height={20} rx={1.5} />}
      </svg>
      <figcaption>{text}{!under && rest > 0.01 && <em> · brakuje {num(rest, 2)} kg</em>}</figcaption>
    </figure>
  );
}
