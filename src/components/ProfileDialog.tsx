import { useState } from 'react';
import { SEXES, type Sex } from '../data/bodies';
import { num, parseNum, todayIso } from '../lib/format';
import { useStore } from '../lib/store';
import { Dialog, Tabs } from './ui';

export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const { state, saveSettings, setWeight } = useStore();
  const last = state.weights.at(-1);
  const before = last ? num(last.kg, 2) : '';
  const [sex, setSex] = useState<Sex | null>(state.settings.sex ?? null);
  const [born, setBorn] = useState(state.settings.born ?? '');
  const [kg, setKg] = useState(before);

  // zmieniona waga to dzisiejszy pomiar, ten sam co w zakładce Ciało
  const save = async () => {
    if (kg.trim() && kg !== before && !(await setWeight(todayIso(), parseNum(kg) || 0))) return;
    if (await saveSettings({ sex, born: born || null })) onClose();
  };

  return (
    <Dialog title="Profil" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="field">
          Płeć
          <Tabs label="Płeć" value={sex} onChange={setSex} options={SEXES} />
        </div>
        <label className="field">Data urodzenia<input type="date" min="1900-01-01" max={todayIso()} value={born} onChange={(e) => setBorn(e.target.value)} /></label>
        <label className="field short">Waga (kg)<input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
        <footer><button className="btn main">Zapisz</button></footer>
      </form>
    </Dialog>
  );
}
