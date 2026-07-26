import 'tek-ms-ds/dist/style.css';
import { Tresorerie } from './tresorerie';
import type { Movement } from './balance';

const app = document.querySelector<HTMLDivElement>('#app')!;

const initialMovements: Movement[] = [
  {
    id: '1',
    type: 'entree',
    amount: 50000,
    label: 'Apport initial',
    date: '2026-07-01T09:00:00.000Z',
  },
  {
    id: '2',
    type: 'entree',
    amount: 18500,
    label: 'Vente au comptant',
    date: '2026-07-02T14:30:00.000Z',
  },
  {
    id: '3',
    type: 'sortie',
    amount: 12000,
    label: 'Achat mission #003',
    date: '2026-07-03T11:15:00.000Z',
  },
];

const tresorerie = new Tresorerie(app);

tresorerie.render({
  movements: initialMovements,
  onMovementCreate: (movement) => {
    console.log('mouvement enregistré', movement);
  },
});
