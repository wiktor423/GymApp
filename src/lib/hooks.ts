import { useEffect, useRef, useState } from 'react';

export type Page = 'trening' | 'postepy' | 'cialo' | 'zdjecia' | 'raport' | 'profil';
const PAGES: Page[] = ['trening', 'postepy', 'cialo', 'zdjecia', 'raport', 'profil'];

const parse = () => {
  const [p, arg] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: PAGES.includes(p as Page) ? (p as Page) : 'trening', arg: arg ?? '' };
};

export const go = (page: Page, arg?: string | number) => {
  location.hash = `/${page}${arg === undefined ? '' : `/${arg}`}`;
};

export function useRoute() {
  const [r, set] = useState(parse);
  useEffect(() => {
    const f = () => set(parse());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, set] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    set(el.clientWidth);
    const o = new ResizeObserver(() => set(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

export function useStored<T>(key: string, init: T) {
  const [v, set] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key);
      return s === null ? init : (JSON.parse(s) as T);
    } catch {
      return init;
    }
  });
  return [
    v,
    (n: T) => {
      set(n);
      try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* tryb prywatny */ }
    },
  ] as const;
}
