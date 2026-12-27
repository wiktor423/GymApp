import type { Sex } from '../data/bodies';
import type { Muscle } from '../data/muscles';

export type Kind = 'barbell' | 'dumbbell' | 'machine' | 'bodyweight' | 'time';

export type Exercise = {
  id: number;
  name: string;
  /** Inne nazwy do wyszukiwania, po przecinku. */
  aka: string;
  kind: Kind;
  primary: Muscle[];
  secondary: Muscle[];
  hidden: boolean;
};
export type SetInput = { kg: number; reps: number; warmup: boolean };
export type SetRow = SetInput & { id: number; at: number; position: number };
export type Entry = {
  id: number;
  date: string;
  exerciseId: number;
  position: number;
  note: string;
  sets: SetRow[];
};
export type Weight = { date: string; kg: number };
export type Photo = { id: number; date: string; file: string; w: number; h: number; note: string };
export type Settings = { name?: string; bar?: number; plates?: number[]; sex?: Sex | null; born?: string | null };

export type State = {
  exercises: Exercise[];
  entries: Entry[];
  weights: Weight[];
  photos: Photo[];
  settings: Settings;
};

export const KIND_NAMES: Record<Kind, string> = {
  barbell: 'Sztanga',
  dumbbell: 'Hantle',
  machine: 'Maszyna',
  bodyweight: 'Masa ciała',
  time: 'Na czas',
};
