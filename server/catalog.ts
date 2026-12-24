import type { Muscle } from '../src/data/muscles.ts';

type Kind = 'barbell' | 'dumbbell' | 'machine' | 'bodyweight' | 'time';
type Row = [name: string, kind: Kind, primary: Muscle[], secondary: Muscle[]];

export const CATALOG: Row[] = [
  ['Wyciskanie leżąc', 'barbell', ['chest'], ['triceps', 'delts']],
  ['Przysiad ze sztangą', 'barbell', ['quads', 'glutes'], ['lowerBack', 'adductors']],
  ['Martwy ciąg', 'barbell', ['lowerBack', 'glutes', 'hamstrings'], ['traps', 'lats', 'forearms', 'quads']],
  ['Wyciskanie żołnierskie', 'barbell', ['delts'], ['triceps', 'traps']],
  ['Podciąganie', 'bodyweight', ['lats'], ['biceps', 'upperBack', 'forearms']],
  ['Wiosłowanie sztangą', 'barbell', ['upperBack', 'lats'], ['biceps', 'rearDelts', 'lowerBack']],

  ['Wyciskanie na skosie', 'barbell', ['chest'], ['delts', 'triceps']],
  ['Wyciskanie wąskim chwytem', 'barbell', ['triceps'], ['chest', 'delts']],
  ['Wyciskanie hantli leżąc', 'dumbbell', ['chest'], ['triceps', 'delts']],
  ['Wyciskanie hantli na skosie', 'dumbbell', ['chest'], ['delts', 'triceps']],
  ['Rozpiętki', 'dumbbell', ['chest'], ['delts']],
  ['Brama (krzyżowanie linek)', 'machine', ['chest'], ['delts']],
  ['Butterfly', 'machine', ['chest'], []],
  ['Dipy', 'bodyweight', ['chest', 'triceps'], ['delts']],
  ['Pompki', 'bodyweight', ['chest'], ['triceps', 'delts', 'abs']],

  ['Podciąganie podchwytem', 'bodyweight', ['lats', 'biceps'], ['upperBack']],
  ['Ściąganie drążka', 'machine', ['lats'], ['biceps', 'upperBack']],
  ['Wiosłowanie na wyciągu', 'machine', ['upperBack', 'lats'], ['biceps', 'rearDelts']],
  ['Wiosłowanie hantlem', 'dumbbell', ['lats', 'upperBack'], ['biceps', 'rearDelts']],
  ['Szrugsy', 'dumbbell', ['traps'], ['forearms']],
  ['Prostowanie grzbietu', 'bodyweight', ['lowerBack'], ['glutes', 'hamstrings']],

  ['Wyciskanie hantli nad głowę', 'dumbbell', ['delts'], ['triceps']],
  ['Wznosy bokiem', 'dumbbell', ['delts'], ['traps']],
  ['Face pull', 'machine', ['rearDelts'], ['upperBack', 'traps']],
  ['Odwrotne rozpiętki', 'dumbbell', ['rearDelts'], ['upperBack']],

  ['Uginanie ze sztangą', 'barbell', ['biceps'], ['forearms']],
  ['Uginanie z hantlami', 'dumbbell', ['biceps'], ['forearms']],
  ['Uginanie młotkowe', 'dumbbell', ['biceps', 'forearms'], []],
  ['Modlitewnik', 'machine', ['biceps'], []],
  ['Prostowanie na wyciągu', 'machine', ['triceps'], []],
  ['Wyciskanie francuskie', 'barbell', ['triceps'], []],
  ['Spacer farmera', 'dumbbell', ['forearms', 'traps'], ['abs', 'obliques']],

  ['Przysiad przedni', 'barbell', ['quads'], ['glutes', 'abs']],
  ['Martwy ciąg sumo', 'barbell', ['glutes', 'adductors'], ['quads', 'hamstrings', 'lowerBack', 'traps']],
  ['Rumuński martwy ciąg', 'barbell', ['hamstrings', 'glutes'], ['lowerBack', 'forearms']],
  ['Hip thrust', 'barbell', ['glutes'], ['hamstrings']],
  ['Suwnica', 'machine', ['quads'], ['glutes', 'adductors']],
  ['Hack przysiad', 'machine', ['quads'], ['glutes']],
  ['Bułgarski przysiad', 'dumbbell', ['quads', 'glutes'], ['adductors']],
  ['Wykroki', 'dumbbell', ['quads', 'glutes'], ['hamstrings']],
  ['Prostowanie nóg', 'machine', ['quads'], []],
  ['Uginanie nóg', 'machine', ['hamstrings'], ['calves']],
  ['Przywodziciele na maszynie', 'machine', ['adductors'], []],
  ['Wspięcia stojąc', 'machine', ['calves'], []],
  ['Wspięcia siedząc', 'machine', ['calves'], []],

  ['Unoszenie nóg w zwisie', 'bodyweight', ['abs'], ['obliques', 'forearms']],
  ['Allahy', 'machine', ['abs'], ['obliques']],
  ['Kółko ab wheel', 'bodyweight', ['abs'], ['lats', 'obliques']],
  ['Deska', 'time', ['abs'], ['obliques']],
  ['Russian twist', 'dumbbell', ['obliques'], ['abs']],
];
