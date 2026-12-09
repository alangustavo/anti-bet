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
    picks: [...picks.values()].map(({ hits, ...p }) => ({ ...p, hitRate: n ? hits / n : 0 })),
    byGroup: [...groups.values()].sort((a, b) => b.contribution - a.contribution),
    bySide: sides,
  };
}
