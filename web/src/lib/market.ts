import {
  priceUniverse,
  riskProfile,
  scoutCard,
  stdevReturns,
  type MarketInput,
  type Position,
  type RiskProfile,
  type ScoutCard,
} from '@engine';

const API = import.meta.env.VITE_API ?? '/api';

export async function cg<T>(ep: string, params: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams({ ep, ...params });
  const r = await fetch(`${API}/cg.php?${q}`);
  if (!r.ok) throw new Error(`CoinGecko (${ep}) respondeu ${r.status}`);
  return r.json() as Promise<T>;
}

interface CgMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number | null;
  total_volume: number;
  price_change_percentage_24h: number | null;
  sparkline_in_7d?: { price: number[] };
}

export interface Asset {
  id: string;
  symbol: string;
  name: string;
  image: string;
  position: Position;
  /** Passe em C$. */
  price: number;
  usd: number;
  change24h: number;
  mcap: number;
  volume: number;
  /** Desvio-padrão diário estimado (fração). */
  volatility: number;
  sparkline: number[];
  risk: RiskProfile;
  scout: ScoutCard;
}

/** Escudo dourado da spec: ouro tokenizado e BTC. */
const GOALKEEPERS = ['pax-gold', 'tether-gold', 'bitcoin'];
const EXCLUDE = /wrapped|staked|bridged|restaked|liquid-staking|-usd|usd-|tether$|usd-coin|dai$|usds$|ethena|binance-peg/;

function isStable(m: CgMarket): boolean {
  const s = m.sparkline_in_7d?.price ?? [];
  if (s.length < 10) return false;
  const lo = Math.min(...s);
  const hi = Math.max(...s);
  return m.current_price > 0.97 && m.current_price < 1.03 && hi / lo < 1.02;
}

/** Volatilidade diária a partir da sparkline horária de 7 dias (√24 × desvio horário). */
function dailyVol(spark: number[]): number {
  if (spark.length < 24) return 0.04;
  return stdevReturns(spark) * Math.sqrt(24);
}

/**
 * Elenco liberado da Série D: Top 100 da CoinGecko, sem stablecoins nem versões
 * wrapped/staked. Goleiros = ouro tokenizado/BTC; o resto é dividido por volatilidade:
 * os mais calmos defendem, os do meio armam, os explosivos atacam.
 */
export async function loadUniverse(): Promise<Asset[]> {
  const [top, gks] = await Promise.all([
    cg<CgMarket[]>('markets', { per_page: '100', page: '1' }),
    cg<CgMarket[]>('markets', { ids: GOALKEEPERS.join(','), per_page: '50' }),
  ]);
  const byId = new Map<string, CgMarket>();
  for (const m of [...gks, ...top]) byId.set(m.id, m);
  // Fora também quem quase não oscila (títulos do Tesouro tokenizados, fundos de yield): não é jogo.
  const all = [...byId.values()].filter(
    (m) => GOALKEEPERS.includes(m.id) || (!isStable(m) && !EXCLUDE.test(m.id) && dailyVol(m.sparkline_in_7d?.price ?? []) >= 0.003),
  );

  const vol = new Map(all.map((m) => [m.id, dailyVol(m.sparkline_in_7d?.price ?? [])]));
  const field = all.filter((m) => !GOALKEEPERS.includes(m.id)).sort((a, b) => vol.get(a.id)! - vol.get(b.id)!);
  const third = Math.ceil(field.length / 3);
  const position = new Map<string, Position>();
  GOALKEEPERS.forEach((id) => position.set(id, 'GK'));
  field.forEach((m, i) => position.set(m.id, i < third ? 'DEF' : i < 2 * third ? 'MID' : 'FWD'));

  const inputs: MarketInput[] = all.map((m) => ({
    id: m.id,
    size: m.market_cap,
    change24h: (m.price_change_percentage_24h ?? 0) / 100,
    volume24h: m.total_volume,
    liquidity: m.market_cap,
    volatility: vol.get(m.id)!,
  }));
  const prices = new Map(priceUniverse(inputs).map((p) => [p.id, p.price]));

  return all
    .map((m, i) => {
      const price = prices.get(m.id)!;
      return {
        id: m.id,
        symbol: m.symbol.toUpperCase(),
        name: m.name,
        image: m.image,
        position: position.get(m.id)!,
        price,
        usd: m.current_price,
        change24h: inputs[i]!.change24h,
        mcap: m.market_cap,
        volume: m.total_volume,
        volatility: vol.get(m.id)!,
        sparkline: m.sparkline_in_7d?.price ?? [],
        risk: riskProfile(vol.get(m.id)!),
        scout: scoutCard(inputs[i]!, price),
      } satisfies Asset;
    })
    .sort((a, b) => b.mcap - a.mcap);
}

/** Fechamentos diários reais (velas da CoinGecko Analyst API, interval=daily). */
export async function dailyCloses(id: string, days = 90): Promise<{ t: number; close: number }[]> {
  const rows = await cg<[number, number, number, number, number][]>('ohlc', { id, days: String(days), interval: 'daily' });
  return rows.map((r) => ({ t: r[0], close: r[4] }));
}

/** Série de 5 min das últimas 24h (para o replay do Amistoso Turbo). */
export async function intradaySeries(id: string): Promise<[number, number][]> {
  const r = await cg<{ prices: [number, number][] }>('market_chart', { id });
  return r.prices;
}

export async function livePrices(ids: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const r = await cg<Record<string, { usd: number }>>('simple_price', { ids: chunk.join(',') });
    for (const [k, v] of Object.entries(r)) out[k] = v.usd;
  }
  return out;
}

/** Executa promessas com concorrência limitada (respeita o rate-limit do proxy). */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}
