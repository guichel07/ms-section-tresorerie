export type MovementType = 'entree' | 'sortie';

export interface Movement {
  id: string;
  type: MovementType;
  amount: number;
  label: string;
  date: string;
  proofImage?: string;
}

export interface MovementWithBalance extends Movement {
  runningBalance: number;
}

function signedAmount(movement: Movement): number {
  return movement.type === 'entree' ? movement.amount : -movement.amount;
}

export function computeBalance(movements: Movement[]): number {
  return movements.reduce((sum, movement) => sum + signedAmount(movement), 0);
}

/**
 * `movements` is expected newest-first (as displayed). The running balance
 * is reconstructed chronologically (oldest first) then re-attached in the
 * original, newest-first order.
 */
export function withRunningBalances(
  movements: Movement[]
): MovementWithBalance[] {
  let running = 0;
  const chronological = [...movements].reverse().map((movement) => {
    running += signedAmount(movement);
    return { ...movement, runningBalance: running };
  });
  return chronological.reverse();
}
