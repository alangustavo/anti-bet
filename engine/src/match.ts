import { isMirror, signedReturn, type Lineup } from './lineup.ts';
import { AWAY_SHIELD, CAPTAIN_MULT, LEAGUE } from './rules.ts';

export type Venue = 'home' | 'away' | 'neutral';
/** Retorno do período por assetId (fração). */
export type Returns = Record<string, number>;

export interface PickContribution {
  assetId: string;
  raw: number;
  /** Retorno na direção escolhida (short inverte). */
  signed: number;
  /** Retorno após o escudo de visitante. */
  adjusted: number;
  /** Contribuição ao retorno do time, já com o bônus de capitão. */
  contribution: number;
}

export interface TeamPerformance {
  /** Retorno ponderado do time (fração). */
  ret: number;
  picks: PickContribution[];
  /** Mandante com os 4 atacantes no verde (na direção escolhida) ganha +1 Gol de Pressão. */
  pressureGoal: boolean;
}

/** Retorno ponderado do time numa janela, aplicando capitão e mando de campo. */
export function teamPerformance(lineup: Lineup, returns: Returns, venue: Venue): TeamPerformance {
  const mult = CAPTAIN_MULT[venue];
  const picks: PickContribution[] = lineup.picks.map((p) => {
    const raw = returns[p.assetId];
    if (raw === undefined || !Number.isFinite(raw)) throw new Error(`Sem retorno para ${p.assetId}`);
    const signed = signedReturn(p, raw);
    // Escudo de visitante: corta pela metade a perda na direção escolhida (vale para long e short).
    const shielded = venue === 'away' && (p.position === 'GK' || p.position === 'DEF') && signed < 0;
    const adjusted = shielded ? signed * AWAY_SHIELD : signed;
    // Capitão: o multiplicador entra como bônus sobre a contribuição, sem renormalizar os pesos.
    const factor = p.assetId === lineup.captain ? mult : 1;
    return { assetId: p.assetId, raw, signed, adjusted, contribution: p.weight * adjusted * factor };
  });
  const ret = picks.reduce((s, p) => s + p.contribution, 0);
  const fwds = lineup.picks.filter((p) => p.position === 'FWD');
  const pressureGoal = venue === 'home' && fwds.length > 0 && fwds.every((p) => signedReturn(p, returns[p.assetId] ?? 0) > 0);
  return { ret, picks, pressureGoal };
}

export type Outcome = 'home' | 'away' | 'draw';

export interface MatchResult {
  homeGoals: number;
  awayGoals: number;
  outcome: Outcome;
  home: TeamPerformance;
  away: TeamPerformance;
  mirror: boolean;
  /** Ambos negativos: placar decidido no contra-ataque. */
  counterAttack: boolean;
}

/**
 * Converte dois retornos em placar.
 * - |diferença| <= margem => empate com gols iguais.
 * - Algum positivo: gols = floor(retorno / passo), e o vencedor tem pelo menos 1 gol a mais.
 * - Ambos negativos: contra-ataque, cada `counterStep` de queda evitada = 1 gol (mínimo 1).
 */
export function scoreline(
  a: number,
  b: number,
  goalStep: number,
  counterStep: number,
  drawMargin: number,
): { a: number; b: number; counterAttack: boolean } {
  const goals = (r: number) => Math.max(0, Math.floor(r / goalStep + 1e-9));
  if (Math.abs(a - b) <= drawMargin + 1e-12) {
    const g = Math.min(goals(a), goals(b));
    return { a: g, b: g, counterAttack: false };
  }
  if (a < 0 && b < 0) {
    const g = Math.max(1, Math.floor(Math.abs(a - b) / counterStep + 1e-9));
    return a > b ? { a: g, b: 0, counterAttack: true } : { a: 0, b: g, counterAttack: true };
  }
  let ga = goals(a);
  let gb = goals(b);
  if (a > b && ga <= gb) ga = gb + 1;
  if (b > a && gb <= ga) gb = ga + 1;
  return { a: ga, b: gb, counterAttack: false };
}

/** Jogo oficial da liga (janela de 24h). */
export function playLeagueMatch(home: Lineup, away: Lineup, returns: Returns): MatchResult {
  const hp = teamPerformance(home, returns, 'home');
  const ap = teamPerformance(away, returns, 'away');

  if (isMirror(home, away)) {
    const g = Math.max(0, Math.floor(hp.ret / LEAGUE.goalStep));
    return { homeGoals: g, awayGoals: g, outcome: 'draw', home: hp, away: ap, mirror: true, counterAttack: false };
  }

  const s = scoreline(hp.ret, ap.ret, LEAGUE.goalStep, LEAGUE.counterStep, LEAGUE.drawMargin);
  const homeGoals = s.a + (hp.pressureGoal ? 1 : 0);
  const awayGoals = s.b;
  const outcome: Outcome = homeGoals > awayGoals ? 'home' : awayGoals > homeGoals ? 'away' : 'draw';
  return { homeGoals, awayGoals, outcome, home: hp, away: ap, mirror: false, counterAttack: s.counterAttack };
}

/** MVP (maior contribuição) e âncora (menor contribuição) do time. */
export function mvpAndAnchor(perf: TeamPerformance): { mvp: PickContribution; anchor: PickContribution } {
  const sorted = [...perf.picks].sort((x, y) => y.contribution - x.contribution);
  return { mvp: sorted[0]!, anchor: sorted[sorted.length - 1]! };
}
