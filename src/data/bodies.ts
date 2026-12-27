import { FEMALE } from './bodyFemale';
import { MALE } from './bodyPaths';
import type { Muscle } from './muscles';

/** box: kadr w układzie rysunku; ma takie same proporcje dla obu sylwetek. */
type Side = { box: string; outline: string; inert: string[]; muscles: Partial<Record<Muscle, string[]>> };
export type Figure = { front: Side; back: Side };
export type Sex = 'f' | 'm';

export const SEXES = [{ id: 'f', name: 'Kobieta' }, { id: 'm', name: 'Mężczyzna' }] as const;
export const figure = (sex?: Sex | null) => (sex === 'f' ? FEMALE : MALE);
