import { sideOf, signedReturn, type Lineup, type Side } from './lineup.ts';
import type { Returns } from './match.ts';

/**
 * Dossiê do técnico: os "dados fechados" que o patrocinador compra. Usa a alocação crua
 * (pesos × direção), sem capitão nem mando: é o que um investidor replicaria no mercado.
 */
export interface GroupStats {
  key: string;
  /** Pick-dias com retorno a favor da direção escolhida. */
  hits: number;
  total: number;
  /** Soma de peso × retorno na direção escolhida (fração do time). */
  contribution: number;
}

export interface PickStats {
  assetId: string;
  side: Side;
  weight: number;
  hitRate: number;
  contribution: number;
}

export interface Dossier {
  days: number;
  /** Curva de capital, começa em 1. */
  equity: number[];
  totalReturn: number;
  /** Maior queda de pico a vale (fração negativa ou 0). */
  maxDrawdown: number;
  positiveDays: number;
  bestDay: number;
  worstDay: number;
  /** Desvio-padrão do retorno diário. */
  volatility: number;
  /** Consistência: retorno médio por dia dividido pela oscilação diária (Sharpe diário, sem taxa livre de risco). */
  consistency: number;
  picks: PickStats[];
  /** Por tipo de cripto, do que mais rendeu ao que menos. */
  byGroup: GroupStats[];
  bySide: Record<Side, GroupStats>;
}

export function maxDrawdown(equity: number[]): number {
  let peak = -Infinity;
  let mdd = 0;
  for (const v of equity) {
    peak = Math.max(peak, v);
    mdd = Math.min(mdd, v / peak - 1);
  }
  return mdd;
}

export function coachDossier(lineup: Lineup, days: Returns[], groupOf: (assetId: string) => string): Dossier {
  const equity = [1];
  const daily: number[] = [];
  const picks = new Map<string, PickStats & { hits: number }>();
  const groups = new Map<string, GroupStats>();
  const sides: Record<Side, GroupStats> = {
    long: { key: 'long', hits: 0, total: 0, contribution: 0 },
    short: { key: 'short', hits: 0, total: 0, contribution: 0 },
  };
  for (const p of lineup.picks) picks.set(p.assetId, { assetId: p.assetId, side: sideOf(p), weight: p.weight, hitRate: 0, contribution: 0, hits: 0 });

  for (const r of days) {
    let day = 0;
    for (const p of lineup.picks) {
      const raw = r[p.assetId];
      if (raw === undefined || !Number.isFinite(raw)) continue;
      const signed = signedReturn(p, raw);
      const c = p.weight * signed;
      const hit = signed > 0 ? 1 : 0;
      day += c;
      const ps = picks.get(p.assetId)!;
      ps.hits += hit;
      ps.contribution += c;
      const key = groupOf(p.assetId);
      const g = groups.get(key) ?? { key, hits: 0, total: 0, contribution: 0 };
      g.hits += hit;
      g.total++;
      g.contribution += c;
      groups.set(key, g);
      const s = sides[sideOf(p)];
      s.hits += hit;
      s.total++;
      s.contribution += c;
    }
    daily.push(day);
    equity.push(equity.at(-1)! * (1 + day));
  }

  const n = daily.length;
  const mean = n ? daily.reduce((s, x) => s + x, 0) / n : 0;
  const volatility = n > 1 ? Math.sqrt(daily.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  return {
    days: n,
    equity,
    totalReturn: equity.at(-1)! - 1,
    maxDrawdown: maxDrawdown(equity),
    positiveDays: daily.filter((d) => d > 0).length,
    bestDay: n ? Math.max(...daily) : 0,
    worstDay: n ? Math.min(...daily) : 0,
    volatility,
    consistency: volatility > 0 ? mean / volatility : 0,
    picks: [...picks.values()].map(({ hits, ...p }) => ({ ...p, hitRate: n ? hits / n : 0 })),
    byGroup: [...groups.values()].sort((a, b) => b.contribution - a.contribution),
    bySide: sides,
  };
}

/** Uma moeda na temporada: quanto rendeu em cada sentido e como a liga estava posicionada. */
export interface AssetEdge {
  assetId: string;
  /** Retorno acumulado comprado (long). */
  longReturn: number;
  /** Retorno acumulado vendido (short), rebalanceado todo dia. */
  shortReturn: number;
  /** Sentido que pagou mais na temporada. */
  bestSide: Side;
  bestReturn: number;
  /** Dias em que o melhor sentido acertou. */
  bestDays: number;
  days: number;
  /** Técnicos da liga que escalaram a moeda no sentido certo / errado. */
  coachesRight: number;
  coachesWrong: number;
  /** Quanto a liga ganhou (ou perdeu) com a moeda: soma de peso × retorno de todos os técnicos. */
  leagueContribution: number;
}

/** Ranking das moedas da temporada pelo melhor sentido, com o posicionamento da liga em cada uma. */
export function assetEdges(days: Returns[], lineups: Lineup[]): AssetEdge[] {
  const ids = new Set<string>();
  for (const r of days) for (const id of Object.keys(r)) ids.add(id);
  const out: AssetEdge[] = [];
  for (const assetId of ids) {
    let lg = 1;
    let sh = 1;
    let up = 0;
    let n = 0;
    for (const r of days) {
      const x = r[assetId];
      if (x === undefined || !Number.isFinite(x)) continue;
      lg *= 1 + x;
      sh *= 1 - x;
      if (x > 0) up++;
      n++;
    }
    if (!n) continue;
    const bestSide: Side = lg >= sh ? 'long' : 'short';
    let coachesRight = 0;
    let coachesWrong = 0;
    let leagueContribution = 0;
    for (const l of lineups) {
      const p = l.picks.find((q) => q.assetId === assetId);
      if (!p) continue;
      if (sideOf(p) === bestSide) coachesRight++;
      else coachesWrong++;
      for (const r of days) {
        const x = r[assetId];
        if (x !== undefined && Number.isFinite(x)) leagueContribution += p.weight * signedReturn(p, x);
      }
    }
    out.push({
      assetId,
      longReturn: lg - 1,
      shortReturn: sh - 1,
      bestSide,
      bestReturn: Math.max(lg, sh) - 1,
      bestDays: bestSide === 'long' ? up : n - up,
      days: n,
      coachesRight,
      coachesWrong,
      leagueContribution,
    });
  }
  return out.sort((a, b) => b.bestReturn - a.bestReturn);
}

/** Uma moeda num sentido, comparando um grupo de técnicos (os melhores) com o resto. */
export interface PickPattern {
  assetId: string;
  side: Side;
  /** Fração do grupo que escalou a moeda nesse sentido (0 a 1). */
  topShare: number;
  /** Fração do resto que escalou a moeda nesse sentido (0 a 1). */
  restShare: number;
  topCount: number;
}

/**
 * Padrões do grupo: moedas que pelo menos `min` técnicos do grupo escalaram no mesmo sentido,
 * da mais repetida à menos, e com que frequência o resto fez o mesmo.
 */
export function pickPatterns(top: Lineup[], rest: Lineup[], min = 2): PickPattern[] {
  const count = (ls: Lineup[]) => {
    const m = new Map<string, number>();
    for (const l of ls) for (const p of l.picks) m.set(`${p.assetId}|${sideOf(p)}`, (m.get(`${p.assetId}|${sideOf(p)}`) ?? 0) + 1);
    return m;
  };
  const t = count(top);
  const r = count(rest);
  const out: PickPattern[] = [];
  for (const [k, n] of t) {
    if (n < min) continue;
    const [assetId, side] = k.split('|') as [string, Side];
    out.push({ assetId, side, topCount: n, topShare: n / top.length, restShare: rest.length ? (r.get(k) ?? 0) / rest.length : 0 });
  }
  return out.sort((a, b) => b.topShare - b.restShare - (a.topShare - a.restShare) || b.topCount - a.topCount);
}

/** Fração do peso total do grupo que está vendida (short). */
export function shortShare(ls: Lineup[]): number {
  let s = 0;
  let w = 0;
  for (const l of ls)
    for (const p of l.picks) {
      w += p.weight;
      if (sideOf(p) === 'short') s += p.weight;
    }
  return w ? s / w : 0;
}
