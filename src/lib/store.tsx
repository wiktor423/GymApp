import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { recordIds } from './calc';
import { todayIso } from './format';
import type { Entry, Exercise, Photo, SetInput, SetRow, Settings, State } from './types';

type Toast = { id: number; text: string; undo?: () => void; error?: boolean };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      headers: body && !form ? { 'content-type': 'application/json' } : undefined,
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Brak połączenia z serwerem');
  }
  const data = await r.json().catch(() => null);
  if (r.status === 401) location.reload(); // sesja wygasła: wraca ekran logowania
  if (!r.ok) throw new Error(data?.error ?? 'Coś poszło nie tak');
  return data as T;
}

function useStoreValue(initial: State) {
  const [state, setState] = useState(initial);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef(0);

  const notify = useCallback((text: string, opt: Partial<Toast> = {}) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, ...opt });
    timer.current = window.setTimeout(() => setToast(null), opt.undo ? 7000 : 4000);
  }, []);

  const actions = useMemo(() => {
    const patch = (fn: (s: State) => Partial<State>) => setState((s) => ({ ...s, ...fn(s) }));
    const putEntry = (e: Entry) =>
      patch((s) => ({
        entries: [...s.entries.filter((x) => x.id !== e.id), e].sort(
          (a, b) => a.date.localeCompare(b.date) || a.position - b.position,
        ),
      }));
    /** Błąd trafia do powiadomienia, a wywołujący dostaje undefined. */
    const guard = <A extends unknown[], T>(fn: (...a: A) => Promise<T>) => async (...a: A): Promise<T | undefined> => {
      try {
        return await fn(...a);
      } catch (e) {
        notify((e as Error).message, { error: true });
        return undefined;
      }
    };

    const addEntry = guard(
      async (date: string, exerciseId: number, extra: { sets?: SetInput[]; note?: string; position?: number } = {}) => {
        const e = await call<Entry>('POST', '/api/entries', { date, exerciseId, ...extra });
        putEntry(e);
        return e;
      },
    );
    const addSet = guard(async (entryId: number, s: SetInput & { position?: number; at?: number }) => {
      const e = await call<Entry>('POST', `/api/entries/${entryId}/sets`, s);
      putEntry(e);
      return e;
    });

    return {
      addEntry,
      addSet,
      removeEntry: guard(async (e: Entry, name: string) => {
        await call('DELETE', `/api/entries/${e.id}`);
        patch((s) => ({ entries: s.entries.filter((x) => x.id !== e.id) }));
        notify(`Usunięto: ${name}`, {
          undo: () => void addEntry(e.date, e.exerciseId, { sets: e.sets, note: e.note, position: e.position }),
        });
      }),
      patchEntry: guard(async (id: number, p: { note?: string; position?: number }) => {
        putEntry(await call<Entry>('PATCH', `/api/entries/${id}`, p));
      }),
      updateSet: guard(async (id: number, s: SetInput) => {
        putEntry(await call<Entry>('PATCH', `/api/sets/${id}`, s));
        return true;
      }),
      removeSet: guard(async (entryId: number, s: SetRow) => {
        putEntry(await call<Entry>('DELETE', `/api/sets/${s.id}`));
        notify('Usunięto serię', { undo: () => void addSet(entryId, s) });
      }),
      saveExercise: guard(async (x: Omit<Exercise, 'id' | 'aka'> & { id?: number }) => {
        const e = await call<Exercise>(x.id ? 'PUT' : 'POST', x.id ? `/api/exercises/${x.id}` : '/api/exercises', x);
        patch((s) => ({
          exercises: x.id ? s.exercises.map((y) => (y.id === e.id ? e : y)) : [...s.exercises, e],
        }));
        return e;
      }),
      setWeight: guard(async (date: string, kg: number | null) => {
        await call(kg === null ? 'DELETE' : 'PUT', `/api/weights/${date}`, kg === null ? undefined : { kg });
        patch((s) => ({
          weights: [...s.weights.filter((w) => w.date !== date), ...(kg === null ? [] : [{ date, kg }])].sort((a, b) =>
            a.date.localeCompare(b.date),
          ),
        }));
        return true;
      }),
      uploadPhoto: guard(async (file: File) => {
        if (file.size > 39 * 1024 * 1024) throw new Error(`${file.name}: plik jest za duży (limit 40 MB)`);
        const f = new FormData();
        f.set('file', file);
        f.set('date', todayIso());
        const p = await call<Photo>('POST', '/api/photos', f);
        patch((s) => ({ photos: sortPhotos([...s.photos, p]) }));
        return p;
      }),
      patchPhoto: guard(async (id: number, p: { date?: string; note?: string }) => {
        const n = await call<Photo>('PATCH', `/api/photos/${id}`, p);
        patch((s) => ({ photos: sortPhotos(s.photos.map((x) => (x.id === id ? n : x))) }));
      }),
      removePhoto: guard(async (id: number) => {
        await call('DELETE', `/api/photos/${id}`);
        patch((s) => ({ photos: s.photos.filter((x) => x.id !== id) }));
        return true;
      }),
      saveSettings: guard(async (v: Settings) => {
        const n = await call<Settings>('PUT', '/api/settings', v);
        patch((s) => ({ settings: { ...s.settings, ...n } }));
        return true;
      }),
    };
  }, [notify]);

  const derived = useMemo(
    () => ({ records: recordIds(state), exById: new Map(state.exercises.map((e) => [e.id, e])) }),
    [state],
  );

  return { state, ...derived, ...actions, toast, notify, closeToast: () => setToast(null) };
}

const sortPhotos = (p: Photo[]) => p.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

const Ctx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export const useStore = () => use(Ctx)!;

function Provider({ initial, children }: { initial: State; children: ReactNode }) {
  return <Ctx value={useStoreValue(initial)}>{children}</Ctx>;
}

export function Store({ children }: { children: ReactNode }) {
  const [initial, setInitial] = useState<State | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    call<State>('GET', '/api/state').then(setInitial, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  if (error)
    return (
      <div className="boot">
        <p>{error}</p>
        <button className="btn" onClick={load}>Spróbuj ponownie</button>
      </div>
    );
  return initial && <Provider initial={initial}>{children}</Provider>;
}
