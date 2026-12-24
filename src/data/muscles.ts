export const MUSCLES = {
  chest: 'Klatka',
  delts: 'Barki',
  rearDelts: 'Tył barków',
  traps: 'Kaptury',
  upperBack: 'Środek pleców',
  lats: 'Najszersze',
  lowerBack: 'Dół pleców',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Przedramiona',
  abs: 'Brzuch',
  obliques: 'Skośne',
  glutes: 'Pośladki',
  quads: 'Czworogłowe',
  hamstrings: 'Dwugłowe uda',
  adductors: 'Przywodziciele',
  calves: 'Łydki',
} as const;

export type Muscle = keyof typeof MUSCLES;
export const MUSCLE_IDS = Object.keys(MUSCLES) as Muscle[];
