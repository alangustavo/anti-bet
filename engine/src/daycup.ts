import type { Lineup } from './lineup.ts';
import { scoreline, teamPerformance, type Returns } from './match.ts';
import { DAY_CUP } from './rules.ts';

export type CupStage = 'qf' | 'sf' | 'final';

export interface CupTie {
  stage: CupStage;
  a: string;
  b: string;
  aGoals: number;
  bGoals: number;
  aRet: number;
  bRet: number;
  counterAttack: boolean;
  /** Empate no placar: decide quem teve o maior retorno ponderado (os "pênaltis"). */
  penalties: boolean;
  winner: string;
}

export interface DayCupResult {
  stages: Record<CupStage, CupTie[]>;
  champion: string;
  runnerUp: string;
  semifinalists: string[];
}

/** Um confronto em campo neutro numa janela de 8h. Mata-mata: sempre há vencedor. */
export function playCupTie(stage: CupStage, a: Lineup, b: Lineup, returns: Returns): CupTie {
  const pa = teamPerformance(a, returns, 'neutral');
  const pb = teamPerformance(b, returns, 'neutral');
  const s = scoreline(pa.ret, pb.ret, DAY_CUP.goalStep, DAY_CUP.counterStep, DAY_CUP.drawMargin);
  const penalties = s.a === s.b;
  // Pênaltis: maior retorno; empate exato favorece o cabeça de chave (lado a).
  const aWins = penalties ? pa.ret >= pb.ret : s.a > s.b;
  return {
    stage,
    a: a.clubId,
    b: b.clubId,
    aGoals: s.a,
    bGoals: s.b,
    aRet: pa.ret,
    bRet: pb.ret,
    counterAttack: s.counterAttack,
    penalties,
    winner: aWins ? a.clubId : b.clubId,
  };
}

/**
 * Mata-mata de 8 em um dia. `seeds` em ordem de cabeça de chave; `windows` são os retornos
 * das 3 janelas de 8h (quartas, semis, final). Chave: 1×8, 4×5 | 2×7, 3×6.
 */
export function dayCup(seeds: Lineup[], windows: Returns[]): DayCupResult {
  if (seeds.length !== DAY_CUP.size) throw new Error(`A Copa do Dia tem ${DAY_CUP.size} técnicos, recebeu ${seeds.length}.`);
  if (windows.length < 3) throw new Error('São necessárias 3 janelas de retorno.');
  const byId = new Map(seeds.map((l) => [l.clubId, l]));
  const pairs: [number, number][] = [[0, 7], [3, 4], [1, 6], [2, 5]];
  const qf = pairs.map(([i, j]) => playCupTie('qf', seeds[i]!, seeds[j]!, windows[0]!));
  const sf = [0, 2].map((k) => playCupTie('sf', byId.get(qf[k]!.winner)!, byId.get(qf[k + 1]!.winner)!, windows[1]!));
  const fin = playCupTie('final', byId.get(sf[0]!.winner)!, byId.get(sf[1]!.winner)!, windows[2]!);
  return {
    stages: { qf, sf, final: [fin] },
    champion: fin.winner,
    runnerUp: fin.winner === fin.a ? fin.b : fin.a,
    semifinalists: sf.map((t) => (t.winner === t.a ? t.b : t.a)),
  };
}

/** Prêmio do patrocinador dividido 60/25/7,5/7,5 (em unidades inteiras, sem perder centavos). */
export function dayCupPrizes(pot: number, r: DayCupResult): Record<string, number> {
  const bps = DAY_CUP.prizeBps;
  const first = Math.floor((pot * bps.first) / 10_000);
  const second = Math.floor((pot * bps.second) / 10_000);
  const semi = Math.floor((pot * bps.semi) / 10_000);
  const out: Record<string, number> = { [r.champion]: first, [r.runnerUp]: second };
  r.semifinalists.forEach((id) => (out[id] = semi));
  // Resto do arredondamento vai para o campeão.
  out[r.champion]! += pot - first - second - 2 * semi;
  return out;
}
