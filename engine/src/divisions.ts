import { zoneOf } from './league.ts';
import { DIVISION_ORDER, DIVISIONS, LEAGUE, type DivisionId } from './rules.ts';

/**
 * - promoted: G-3 e com o mínimo da divisão de cima travado.
 * - promotion_blocked: G-3, mas sem poupança suficiente para subir; fica onde está.
 * - stays: meio da tabela (ou campeão da Série A).
 * - relegated: Z-4, cai uma divisão.
 * - underfunded: sacou e ficou abaixo do mínimo da própria divisão; desce até a que o saldo cobre.
 */
export type Movement = 'promoted' | 'promotion_blocked' | 'stays' | 'relegated' | 'underfunded';

export interface NextSeason {
  division: DivisionId;
  movement: Movement;
  /** Quanto falta travar para subir (só em promotion_blocked). */
  missingUsd: number;
}

const above = (d: DivisionId) => DIVISION_ORDER[DIVISION_ORDER.indexOf(d) + 1];
const below = (d: DivisionId) => DIVISION_ORDER[DIVISION_ORDER.indexOf(d) - 1];

/** Divisão mais alta que o saldo travado cobre (sem considerar mérito). */
export function fundedUpTo(lockedUsd: number): DivisionId | null {
  let best: DivisionId | null = null;
  for (const d of DIVISION_ORDER) if (lockedUsd >= DIVISIONS[d].minLockedUsd) best = d;
  return best;
}

/** Pode entrar na Série D quem tem o mínimo travado; as outras só se chega subindo. */
export function canJoinEntry(lockedUsd: number): boolean {
  return lockedUsd >= DIVISIONS[DIVISION_ORDER[0]!].minLockedUsd;
}

/** Onde o técnico joga a próxima temporada: mérito (posição) + poupança (saldo travado). */
export function nextDivision(current: DivisionId, rank: number, lockedUsd: number, clubs = LEAGUE.clubs): NextSeason {
  // Saldo abaixo do mínimo da própria divisão: desce até onde o saldo cobre (no mínimo a base).
  if (lockedUsd < DIVISIONS[current].minLockedUsd && current !== DIVISION_ORDER[0]) {
    const funded = fundedUpTo(lockedUsd) ?? DIVISION_ORDER[0]!;
    const idx = Math.min(DIVISION_ORDER.indexOf(funded), DIVISION_ORDER.indexOf(current) - 1);
    return { division: DIVISION_ORDER[Math.max(0, idx)]!, movement: 'underfunded', missingUsd: 0 };
  }
  const zone = zoneOf(rank, clubs);
  if (zone === 'promotion') {
    const up = above(current);
    if (!up) return { division: current, movement: 'stays', missingUsd: 0 };
    const need = DIVISIONS[up].minLockedUsd;
    return lockedUsd >= need
      ? { division: up, movement: 'promoted', missingUsd: 0 }
      : { division: current, movement: 'promotion_blocked', missingUsd: need - lockedUsd };
  }
  if (zone === 'relegation') {
    const down = below(current);
    return down ? { division: down, movement: 'relegated', missingUsd: 0 } : { division: current, movement: 'stays', missingUsd: 0 };
  }
  return { division: current, movement: 'stays', missingUsd: 0 };
}
