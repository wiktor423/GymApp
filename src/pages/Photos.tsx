import { useRef, useState } from 'react';
import { Dialog, Icon } from '../components/ui';
import { dayYear, num, todayIso } from '../lib/format';
import { useStore } from '../lib/store';
import type { Photo } from '../lib/types';

const src = (p: Photo, small = false) => `/photos/${small ? 's-' : ''}${p.file}`;

export function Photos() {
  const { state, uploadPhoto } = useStore();
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [pair, setPair] = useState<number[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const photos = [...state.photos].reverse();

  const upload = async (files: Iterable<File>) => {
    const list = [...files];
    setBusy(list.length);
    for (const f of list) {
      await uploadPhoto(f);
      setBusy((n) => n - 1);
    }
  };
  const click = (p: Photo) => {
    if (!pair) return setOpen(p.id);
    setPair(pair.includes(p.id) ? pair.filter((x) => x !== p.id) : [...pair, p.id].slice(-2));
  };
  const chosen = pair?.length === 2 ? state.photos.filter((p) => pair.includes(p.id)) : [];
  const current = state.photos.find((p) => p.id === open);

  return (
    <div
      className={`photos${over ? ' over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}
    >
      <header className="head">
        <h1>Zdjęcia</h1>
        <div className="row">
          {photos.length > 1 && <button className="btn" aria-pressed={!!pair} onClick={() => setPair(pair ? null : [])}>{pair ? 'Zakończ' : 'Porównaj'}</button>}
          <button className="btn main" disabled={busy > 0} onClick={() => input.current!.click()}>{busy ? `Wgrywam (${busy})` : <><Icon name="plus" />Dodaj</>}</button>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void upload([...e.target.files!]); e.target.value = ''; }} />
        </div>
      </header>

      {pair && (chosen.length === 2 ? <Compare a={chosen[0]} b={chosen[1]} /> : <p className="none">Wybierz dwa zdjęcia</p>)}
      {!photos.length && <button className="drop" onClick={() => input.current!.click()}>Przeciągnij zdjęcia tutaj albo kliknij</button>}

      <div className="grid">
        {photos.map((p) => (
          <button key={p.id} className="ph" aria-pressed={pair ? pair.includes(p.id) : undefined} onClick={() => click(p)}>
            <img src={src(p, true)} alt={p.note || `Zdjęcie, ${dayYear(p.date)}`} loading="lazy" width={p.w} height={p.h} />
            <span>{dayYear(p.date)}</span>
          </button>
        ))}
      </div>
      {current && <PhotoDialog key={current.id} p={current} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PhotoDialog({ p, onClose }: { p: Photo; onClose: () => void }) {
  const { patchPhoto, removePhoto } = useStore();
  const [note, setNote] = useState(p.note);
  const [sure, setSure] = useState(false);
  return (
    <Dialog title={dayYear(p.date)} onClose={onClose} wide>
      <div className="photo-view">
        <img src={src(p)} alt={p.note || 'Zdjęcie'} />
        <div className="photo-meta">
          <label className="field">Data<input type="date" max={todayIso()} value={p.date} onChange={(e) => e.target.value && void patchPhoto(p.id, { date: e.target.value })} /></label>
          <label className="field grow">Notatka<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== p.note && void patchPhoto(p.id, { note })} /></label>
          {sure ? (
            <div className="row">
              <button className="btn main" onClick={async () => (await removePhoto(p.id)) && onClose()}>Usuń na zawsze</button>
              <button className="btn" onClick={() => setSure(false)}>Zostaw</button>
            </div>
          ) : (
            <button className="btn" onClick={() => setSure(true)}>Usuń</button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function Compare({ a, b }: { a: Photo; b: Photo }) {
  const { state } = useStore();
  const [cut, setCut] = useState(50);
  // ostatni pomiar wagi nie starszy niż 14 dni od zdjęcia
  const kg = (p: Photo) => {
    const w = [...state.weights].reverse().find((x) => x.date <= p.date);
    return w && Date.parse(p.date) - Date.parse(w.date) <= 14 * 864e5 ? ` · ${num(w.kg)} kg` : '';
  };
  return (
    <figure className="compare">
      <div className="compare-box" style={{ '--cut': `${cut}%` } as React.CSSProperties}>
        <img src={src(b)} alt={`Po, ${dayYear(b.date)}`} />
        <img className="before" src={src(a)} alt={`Przed, ${dayYear(a.date)}`} />
        <i />
        <input type="range" min={0} max={100} step={0.5} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Podział zdjęć" />
      </div>
      <figcaption><span>{dayYear(a.date)}{kg(a)}</span><span>{dayYear(b.date)}{kg(b)}</span></figcaption>
    </figure>
  );
}
