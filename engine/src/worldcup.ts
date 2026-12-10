import { WORLD_CUP_RULES, type DivisionId } from './rules.ts';

/**
 * Classificação do Mundial: ponderada pela consistência ao longo do ano.
 * - nota da temporada = aproveitamento (pontos ÷ máximo possível) × peso da divisão;
 * - nota do ano = soma das 4 melhores temporadas (de 5). Quem jogou 1 temporada soma no máximo
 *   uma parcela; quem jogou o ano inteiro soma quatro. Descartar a pior dá margem para um tropeço;
 * - mínimo de 3 temporadas para se classificar;
 * - desempate: menor desvio-padrão dos pontos por rodada (o mais consistente).
 */
export interface SeasonRecord {
  division: DivisionId;
  points: number;
  /** Rodadas disputadas na temporada (o máximo é rounds × 3 pontos). */
  rounds: number;
  /** Pontos por rodada (0, 1 ou 3), para o desempate por consistência. */
  roundPoints?: number[];
}

export interface CoachYear {
  coachId: string;
  seasons: SeasonRecord[];
}

export interface WorldCupStanding {
  coachId: string;
  score: number;
  seasonsPlayed: number;
  /** Notas das temporadas que contaram (as melhores), da maior para a menor. */
  counted: number[];
  volatility: number;
  eligible: boolean;
  qualified: boolean;
  rank: number;
}

export function seasonScore(s: SeasonRecord): number {
  const max = s.rounds * 3;
  return max > 0 ? (s.points / max) * WORLD_CUP_RULES.divisionWeight[s.division] : 0;
}

const stdev = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

export function worldCupRanking(coaches: CoachYear[], rules = WORLD_CUP_RULES): WorldCupStanding[] {
  const rows = coaches.map((c) => {
    const scores = c.seasons.map(seasonScore).sort((a, b) => b - a);
    const counted = scores.slice(0, rules.bestSeasons);
    return {
      coachId: c.coachId,
      score: counted.reduce((a, b) => a + b, 0),
      seasonsPlayed: c.seasons.length,
      counted,
      volatility: stdev(c.seasons.flatMap((s) => s.roundPoints ?? [])),
      eligible: c.seasons.length >= rules.minSeasons,
    };
  });
  rows.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score || a.volatility - b.volatility || a.coachId.localeCompare(b.coachId));
  return rows.map((r, i) => ({ ...r, rank: i + 1, qualified: r.eligible && i < rules.qualifiers }));
}

/** Chaveamento do mata-mata: 1º × 32º, 2º × 31º... (melhor campanha enfrenta a pior classificada). */
export function knockoutBracket<T>(seeded: T[]): [T, T][] {
  const n = seeded.length;
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error('o mata-mata precisa de 2, 4, 8, 16 ou 32 classificados');
  // Ordem clássica de chave: 1 e 2 só se encontram na final.
  let order = [1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size + 1 - s]);
  }
  const pairs: [T, T][] = [];
  for (let i = 0; i < n; i += 2) pairs.push([seeded[order[i]! - 1]!, seeded[order[i + 1]! - 1]!]);
  return pairs;
}
