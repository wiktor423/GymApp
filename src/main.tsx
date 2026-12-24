import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Gate } from './pages/Gate';
import { Store } from './lib/store';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <Gate>{(user) => <Store><App user={user} /></Store>}</Gate>,
);
