import { useEffect, useRef, useState, type ReactNode } from 'react';
import { num, parseNum } from '../lib/format';

const PATHS = {
  plus: 'M8 2.500v11M2.500 8h11',
  minus: 'M2.500 8h11',
  x: 'M3.500 3.500l9 9M12.500 3.500l-9 9',
  left: 'M10 3L5 8l5 5',
  right: 'M6 3l5 5-5 5',
  up: 'M3 10l5-5 5 5',
  check: 'M3 8.500l3.500 3.500L13 4.500',
  gear: 'M2 4.500h5.500M11.500 4.500H14M2 11.500h2.500M8.500 11.500H14M9.500 2.500v4M6.500 9.500v4',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d={PATHS[name]} /></svg>
);

export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T | null; options: readonly { id: T; name: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>
      ))}
    </div>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    if (!d.querySelector('[autofocus]')?.matches(':focus') && !d.querySelector('input:focus')) d.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-in">
        <header>
          <h2>{title}</h2>
          <button className="ic" onClick={onClose} aria-label="Zamknij"><Icon name="x" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Pole liczbowe z przyciskami ±. Przyjmuje przecinek i kropkę. */
export function Stepper({ value, onChange, step, min, max, label, unit, onEnter }: {
  value: number; onChange: (n: number) => void; step: number; min: number; max: number; label: string; unit: string; onEnter?: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const bump = (d: number) => {
    setText(null);
    onChange(clamp(value + d));
  };
  return (
    <div className="stepper">
      <button onClick={() => bump(-step)} aria-label={`${label}: mniej`}><Icon name="minus" /></button>
      <label>
        <input
          inputMode="decimal"
          aria-label={label}
          value={text ?? num(value, 2)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseNum(e.target.value);
            if (Number.isFinite(n) && n >= min && n <= max) onChange(clamp(n));
          }}
          onBlur={() => setText(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onEnter?.();
            if (e.key === 'ArrowUp') { e.preventDefault(); bump(step); }
            if (e.key === 'ArrowDown') { e.preventDefault(); bump(-step); }
          }}
        />
        <span>{unit}</span>
      </label>
      <button onClick={() => bump(step)} aria-label={`${label}: więcej`}><Icon name="plus" /></button>
    </div>
  );
}
