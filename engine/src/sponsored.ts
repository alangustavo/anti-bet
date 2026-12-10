import { SPONSORED } from './rules.ts';

/**
 * Liga patrocinada em formato de ranking de rentabilidade: não há partidas. Cada técnico monta
 * uma carteira (pesos somando 100%) com as moedas escolhidas pelo investidor; a classificação é o
 * retorno acumulado da carteira. Desempate: menor queda máxima (drawdown) no período.
 */
export type Weights = Record<string, number>;
/** Preços por ativo em cada fechamento de rodada: índice 0 = trava, 1..n = fim de cada rodada. */
export type PriceSeries = Record<string, number[]>;

export interface PortfolioEntry {
  id: string;
  weights: Weights;
}

export interface PortfolioStanding {
  id: string;
  /** Retorno acumulado ao fim de cada rodada (fração). */
  curve: number[];
  ret: number;
  maxDrawdown: number;
  rank: number;
}

/** Valor da carteira (base 1) a cada fechamento: rebalanceamento só na trava (buy & hold). */
export function portfolioCurve(weights: Weights, prices: PriceSeries, upTo?: number): number[] {
  const ids = Object.keys(weights);
  const len = Math.min(...ids.map((a) => prices[a]?.length ?? 0));
  if (!ids.length || len < 1) return [];
  const n = Math.min(len, upTo === undefined ? len : upTo + 1);
  const out: number[] = [];
  for (let k = 1; k < n; k++) {
    let v = 0;
    for (const a of ids) {
      const p0 = prices[a]![0]!;
      v += p0 > 0 ? weights[a]! * (prices[a]![k]! / p0) : weights[a]!;
    }
    out.push(v - 1);
  }
  return out;
}

/** Queda máxima da curva de retorno (fração), a partir do pico. */
export function curveDrawdown(curve: number[]): number {
  let peak = 1;
  let dd = 0;
  for (const r of curve) {
    const v = 1 + r;
    peak = Math.max(peak, v);
    dd = Math.max(dd, (peak - v) / peak);
  }
  return dd;
}

/** Classificação após `upTo` rodadas (padrão: todas as disponíveis). */
export function returnRanking(entries: PortfolioEntry[], prices: PriceSeries, upTo?: number): PortfolioStanding[] {
  const rows = entries.map((e) => {
    const curve = portfolioCurve(e.weights, prices, upTo);
    return { id: e.id, curve, ret: curve.at(-1) ?? 0, maxDrawdown: curveDrawdown(curve) };
  });
  rows.sort((a, b) => b.ret - a.ret || a.maxDrawdown - b.maxDrawdown || a.id.localeCompare(b.id));
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

export interface SponsoredSplit {
  podium: number[];
  platform: number;
  worldCup: number;
}

/** Divide o prêmio (em unidades inteiras, ex.: lamports ou centavos): 70% pódio, 20% plataforma, 10% Mundial. */
export function sponsoredPrizeSplit(prize: number, podiumSize: 3 | 4 = 3): SponsoredSplit {
  const podium = SPONSORED.podiumBps[podiumSize].map((b) => Math.floor((prize * b) / 10_000));
  const worldCup = Math.floor((prize * SPONSORED.bps.worldCup) / 10_000);
  // Arredondamentos ficam com a plataforma, para a soma fechar exata.
  const platform = prize - worldCup - podium.reduce((a, b) => a + b, 0);
  return { podium, platform, worldCup };
}

/** Janela da Liga Relâmpago de um dia: 00:00 → 06:00 UTC, com o fechamento de cada rodada de 1h. */
export function flashLeagueWindow(day: Date): { start: Date; end: Date; closes: Date[] } {
  const { startUtcHour, hours } = SPONSORED.flash;
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), startUtcHour));
  const closes = Array.from({ length: hours }, (_, i) => new Date(start.getTime() + (i + 1) * 3_600_000));
  return { start, end: closes.at(-1)!, closes };
}
