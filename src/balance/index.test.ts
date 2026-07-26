import { describe, expect, it } from 'vitest';
import { computeBalance, withRunningBalances, type Movement } from './index';

function makeMovements(): Movement[] {
  // Newest first, as displayed in the list.
  return [
    {
      id: '3',
      type: 'sortie',
      amount: 2000,
      label: 'Achat mission #003',
      date: '2026-07-03T10:00:00.000Z',
    },
    {
      id: '2',
      type: 'entree',
      amount: 5000,
      label: 'Vente au comptant',
      date: '2026-07-02T10:00:00.000Z',
    },
    {
      id: '1',
      type: 'entree',
      amount: 10000,
      label: 'Apport initial',
      date: '2026-07-01T10:00:00.000Z',
    },
  ];
}

describe('computeBalance', () => {
  it('sums entrées and subtracts sorties', () => {
    expect(computeBalance(makeMovements())).toBe(13000);
  });

  it('returns 0 for an empty list', () => {
    expect(computeBalance([])).toBe(0);
  });

  it('can go negative when sorties exceed entrées', () => {
    const movements: Movement[] = [
      { id: '1', type: 'sortie', amount: 500, label: 'Achat', date: '' },
    ];
    expect(computeBalance(movements)).toBe(-500);
  });
});

describe('withRunningBalances', () => {
  it('reconstructs the running balance chronologically and keeps the newest-first order', () => {
    const result = withRunningBalances(makeMovements());

    expect(result.map((m) => m.id)).toEqual(['3', '2', '1']);
    expect(result.map((m) => m.runningBalance)).toEqual([13000, 15000, 10000]);
  });

  it('does not mutate the input movements', () => {
    const movements = makeMovements();
    const original = JSON.parse(JSON.stringify(movements));
    withRunningBalances(movements);
    expect(movements).toEqual(original);
  });

  it('returns an empty array for an empty list', () => {
    expect(withRunningBalances([])).toEqual([]);
  });
});
