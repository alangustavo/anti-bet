import { SEASON } from './rules.ts';

/**
 * Mata-mata final da temporada (G-4 dos pontos corridos): 1º × 4º e 2º × 3º, depois a final.
 * Cada confronto dura 2 dias e vale o retorno acumulado da carteira nos dois dias; empate
 * favorece quem fez a melhor campanha nos pontos corridos. O 3º lugar do pódio é o
 * semifinalista eliminado com a melhor campanha.
 */
export interface PlayoffTie {
  home: string;
  away: string;
  homeRet: number;
  awayRet: number;
  winner: string;
}

export interface PlayoffResult {
  semis: [PlayoffTie, PlayoffTie];
  final: PlayoffTie;
  podium: [string, string, string];
}

/** Retorno acumulado (composto) de uma lista de retornos diários. */
export const compound = (daily: number[]) => daily.reduce((v, r) => v * (1 + r), 1) - 1;

/**
 * `seeds`: os 4 primeiros, na ordem da tabela. `dailyReturn(club, day)`: retorno do time no
 * dia `day` do mata-mata (0..3: semifinais nos dias 0–1, final nos dias 2–3).
 */
export function seasonPlayoff(seeds: string[], dailyReturn: (club: string, day: number) => number): PlayoffResult {
  if (seeds.length !== SEASON.playoff.teams || new Set(seeds).size !== seeds.length) throw new Error('o mata-mata final precisa de 4 times distintos');
  const legs = SEASON.playoff.legs;
  const seedOf = (c: string) => seeds.indexOf(c);
  const tie = (home: string, away: string, first: number): PlayoffTie => {
    const days = Array.from({ length: legs }, (_, i) => first + i);
    const homeRet = compound(days.map((d) => dailyReturn(home, d)));
    const awayRet = compound(days.map((d) => dailyReturn(away, d)));
    const winner = homeRet > awayRet ? home : awayRet > homeRet ? away : seedOf(home) < seedOf(away) ? home : away;
    return { home, away, homeRet, awayRet, winner };
  };
  const [s1, s2, s3, s4] = seeds as [string, string, string, string];
  const semis: [PlayoffTie, PlayoffTie] = [tie(s1, s4, 0), tie(s2, s3, 0)];
  const final = tie(semis[0].winner, semis[1].winner, legs);
  const losers = semis.map((t) => (t.winner === t.home ? t.away : t.home)).sort((a, b) => seedOf(a) - seedOf(b));
  const runnerUp = final.winner === final.home ? final.away : final.home;
  return { semis, final, podium: [final.winner, runnerUp, losers[0]!] };
}
