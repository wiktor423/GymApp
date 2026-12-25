/** Małe litery, bez polskich znaków i interpunkcji. */
export const fold = (s: string) =>
  s.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const akaList = (aka: string) => aka.split(',').map((x) => x.trim()).filter(Boolean);

// „curls” ma znaleźć „curl”
const stem = (w: string) => (w.length > 3 ? w.replace(/s$/, '') : w);

/** Każde słowo zapytania zaczyna jakieś słowo tekstu; „pullup” znajduje też „pull up”. */
export function matches(text: string, query: string) {
  const q = fold(query).split(' ').filter(Boolean).map(stem);
  const words = fold(text).split(' ');
  if (q.every((t) => words.some((w) => w.startsWith(t)))) return true;
  const joined = q.join('');
  return words.some((_, i) => words.slice(i).join('').startsWith(joined));
}

/** Zapytanie to dokładnie jedna z nazw ćwiczenia. */
export const isExact = (ex: { name: string; aka: string }, query: string) =>
  [ex.name, ...akaList(ex.aka)].some((n) => fold(n) === fold(query));

/** null: nie pasuje; '': pasuje po nazwie; tekst: inna nazwa, po której pasuje. */
export function findBy(ex: { name: string; aka: string }, query: string): string | null {
  if (matches(ex.name, query)) return '';
  return akaList(ex.aka).find((a) => matches(a, query)) ?? (matches(`${ex.name} ${ex.aka}`, query) ? '' : null);
}
