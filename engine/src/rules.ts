// Todas as constantes de regra do jogo num só lugar (spec §4–§7 + padrões aprovados).
// Retornos são frações: 0.034 = +3,4%.

export type Position = 'GK' | 'DEF' | 'MID' | 'FWD';
export type DivisionId = 'D' | 'C' | 'B' | 'A';

export const FORMATION: Record<Position, number> = { GK: 1, DEF: 3, MID: 3, FWD: 4 };
export const SQUAD_SIZE = 11;

/** Limites de peso por ativo (padrão aprovado): soma = 100%. */
export const WEIGHT_MIN = 0.03;
export const WEIGHT_MAX = 0.2;

export const POINTS = { win: 3, draw: 1, loss: 0 } as const;

export const LEAGUE = {
  clubs: 20,
  rounds: 38,
  /** +1,0% de retorno ponderado = 1 gol. */
  goalStep: 0.01,
  /** |diferença| <= 0,15 p.p. => empate. */
  drawMargin: 0.0015,
  /** Ambos negativos: cada 0,5% de queda evitada = 1 gol (padrão aprovado). */
  counterStep: 0.005,
  promoted: 3,
  relegated: 4,
} as const;

/**
 * Formato oficial da temporada (calendário anual): 28 clubes em turno e returno = 54 rodadas
 * diárias, depois um mata-mata final do G-4 (semifinais e final, ida e volta, 1 dia por jogo):
 * 58 dias de jogo + 1 de liquidação, preenchendo a janela de trava de 59–62 dias. O Modo Demo
 * usa LEAGUE (20 clubes, 38 rodadas) como prévia compacta da Série D.
 */
export const SEASON = {
  clubs: 28,
  rounds: 54,
  /** Dia do mês (UTC) em que as temporadas travam: fora da virada do ano. */
  lockDay: 10,
  /** Janela de trava do principal, em dias (saque após a liquidação). */
  lockDays: 60,
  promoted: 4,
  relegated: 5,
  /** Mata-mata final: 1º × 4º e 2º × 3º, depois a final; cada confronto em 2 dias (retorno acumulado). */
  playoff: { teams: 4, legs: 2 },
  /** Dias de jogo do mata-mata final (semifinais + final). */
  playoffDays: 4,
} as const;

/** Rodadas (e escalações) fecham à 00:00 UTC: o que estiver salvo até lá joga a rodada seguinte. */
export const ROUND_CLOSE_UTC_HOUR = 0;

/**
 * Mundial: fim do ano, no lugar de uma 6ª temporada. Classificação ponderada pela consistência
 * (soma das melhores temporadas do ano × peso da divisão) e mata-mata direto de 32.
 */
export const WORLD_CUP_RULES = {
  qualifiers: 32,
  /** Quantas temporadas contam (as melhores). */
  bestSeasons: 4,
  /** Mínimo de temporadas disputadas no ano para se classificar. */
  minSeasons: 3,
  divisionWeight: { D: 1, C: 1.25, B: 1.5, A: 2 } as Record<DivisionId, number>,
  /** Cada fase do mata-mata é um confronto de 7 rodadas diárias (retorno acumulado). */
  tieDays: 7,
} as const;

/**
 * Liga patrocinada: ranking de rentabilidade (sem partidas). O investidor escolhe as moedas,
 * a duração e o prêmio; o pódio (3 ou 4) leva 70%, a plataforma 20% e o Mundial 10%.
 * Liga Relâmpago: 00:00 → 06:00 UTC, 6 rodadas de 1h.
 */
export const SPONSORED = {
  bps: { podium: 7000, platform: 2000, worldCup: 1000 },
  /** Fatias do prêmio total por posição (somam 70%). */
  podiumBps: { 3: [3500, 2100, 1400], 4: [2800, 2100, 1400, 700] } as Record<3 | 4, number[]>,
  flash: { startUtcHour: 0, hours: 6 },
} as const;

export const FRIENDLY = {
  durationSec: 15 * 60,
  turboDurationSec: 2 * 60,
  tickSec: 15,
  goalStep: 0.0015,
  counterStep: 0.002,
  /** Golaço de Arrancada: atacante/capitão sobe +0,60% em até 3 min => +0,05% no time. */
  sprintRise: 0.006,
  sprintWindowSec: 180,
  sprintBonus: 0.0005,
  /** Gol Contra: atacante cai -1,20% no jogo => anula 1 gol. */
  ownGoalDrop: -0.012,
} as const;

/**
 * Copa do Dia: o patrocinador (perfil day trade) convida 8 técnicos de qualquer liga para um
 * mata-mata num único dia UTC. Quartas 00h–08h, semis 08h–16h, final 16h–24h, mando neutro.
 * Grátis para os jogadores; o prêmio é posto pelo patrocinador.
 */
export const DAY_CUP = {
  size: 8,
  windowHours: 8,
  /** Janela de 8h: +0,5% de retorno ponderado = 1 gol. */
  goalStep: 0.005,
  drawMargin: 0.0008,
  counterStep: 0.0025,
  prizeBps: { first: 6000, second: 2500, semi: 750 },
} as const;

/**
 * Contrato de patrocínio (vale a temporada), em basis points:
 * - 30% técnico patrocinado: renda paga 1/38 por rodada em que ele entrega a escalação;
 * - 40% prêmio da liga: direto ao top 3, na proporção 40:22:13 (não passa de novo pelo split do yield);
 * - 10% WorldCupVault;
 * - 20% plataforma (quem coleta, organiza e entrega os dados).
 */
export const SPONSORSHIP = {
  seasonRounds: 38,
  bps: { coach: 3000, leaguePrize: 4000, worldCup: 1000, platform: 2000 },
} as const;

export const CAPTAIN_MULT = { home: 2.5, away: 2.0, neutral: 2.0 } as const;
/** Fora de casa: GK e DEF têm perdas reduzidas a 50%. */
export const AWAY_SHIELD = 0.5;

/** Split do yield ao fim da liga, em basis points (soma 10_000). */
export const YIELD_SPLIT_BPS = { first: 4000, second: 2200, third: 1300, worldCup: 2000, treasury: 500 } as const;
export const WORLD_CUP_SPLIT_BPS = { first: 5000, second: 3000, third: 2000 } as const;

/**
 * Divisões = alocação de recursos (poupança). Para jogar uma divisão é preciso ter o mínimo
 * travado no cofre; para subir, é preciso também terminar no G-3 da divisão de baixo.
 * Cada divisão tem ainda seu universo de ativos.
 */
export interface Division {
  id: DivisionId;
  name: string;
  /** Principal mínimo travado no cofre para jogar a divisão (USD). */
  minLockedUsd: number;
}

/** Da base ao topo. */
export const DIVISION_ORDER: DivisionId[] = ['D', 'C', 'B', 'A'];

// PROVISÓRIO: valores a definir pelo produto (docs/IDEIAS.md).
export const DIVISIONS: Record<DivisionId, Division> = {
  D: { id: 'D', name: 'Série D', minLockedUsd: 10 },
  C: { id: 'C', name: 'Série C', minLockedUsd: 50 },
  B: { id: 'B', name: 'Série B', minLockedUsd: 200 },
  A: { id: 'A', name: 'Série A', minLockedUsd: 1000 },
};

export const MAX_TRANSFERS_PER_ROUND = 3;
/** Liquidez mínima para pools da cauda longa (filtro anti-fraude). */
export const MIN_POOL_LIQUIDITY_USD = 100_000;
