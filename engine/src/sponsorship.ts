import { SPONSORSHIP, YIELD_SPLIT_BPS } from './rules.ts';

export interface SponsorshipSplit {
  /** Renda do técnico na temporada inteira (paga por rodada entregue). */
  coach: number;
  /** Vai direto ao top 3 da liga do técnico. */
  leaguePrize: number;
  worldCup: number;
  platform: number;
}

/**
 * Divide um contrato de patrocínio (em unidades inteiras, ex.: centavos ou lamports) em
 * 30/40/10/20. O resto do arredondamento fica no prêmio da liga.
 */
export function sponsorshipSplit(amount: number): SponsorshipSplit {
  const b = SPONSORSHIP.bps;
  const coach = Math.floor((amount * b.coach) / 10_000);
  const worldCup = Math.floor((amount * b.worldCup) / 10_000);
  const platform = Math.floor((amount * b.platform) / 10_000);
  return { coach, leaguePrize: amount - coach - worldCup - platform, worldCup, platform };
}

/**
 * Renda do técnico até agora: 1/38 da parte dele por rodada em que entregou a escalação.
 * Rodadas sem escalação não são pagas (a parte volta ao patrocinador no fim do contrato).
 */
export function coachEarnings(coachShare: number, deliveredRounds: number): number {
  const rounds = Math.min(Math.max(0, deliveredRounds), SPONSORSHIP.seasonRounds);
  return Math.floor((coachShare * rounds) / SPONSORSHIP.seasonRounds);
}

/**
 * Prêmio da liga vindo do patrocínio, direto ao top 3 na proporção do split do yield (40:22:13).
 * Não passa de novo pelos 20% da Copa e 5% do protocolo: essas partes já saíram no contrato.
 */
export function leaguePrizeSplit(amount: number): { first: number; second: number; third: number } {
  const { first: f, second: s, third: t } = YIELD_SPLIT_BPS;
  const total = f + s + t;
  const second = Math.floor((amount * s) / total);
  const third = Math.floor((amount * t) / total);
  return { first: amount - second - third, second, third };
}
