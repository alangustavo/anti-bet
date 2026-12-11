import {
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
  // Timeout + 1 nova tentativa: uma requisição pendurada não pode travar a temporada inteira.
  const get = () => fetch(`${API}/cg.php?${q}`, { signal: AbortSignal.timeout(20_000) });
  const r = await get().catch(get);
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
  usd: number;
  change24h: number;
  mcap: number;
  volume: number;
  /** Desvio-padrão diário estimado (fração). */
  volatility: number;
  sparkline: number[];
  risk: RiskProfile;
  scout: ScoutCard;
  /** Ativo do mundo real tokenizado (ouro dos goleiros e as ações tokenizadas). */
  rwa: boolean;
}

/** RWA no elenco: as maiores ações tokenizadas, uma por empresa. Nenhuma entra no Top 100 por valor de mercado. */
const RWA_STOCKS = 5;
const GOLD = ['pax-gold', 'tether-gold'];
/** Só empresas listadas em bolsa: a categoria também traz pré-IPO (SpaceX) e preferenciais que quase não oscilam (STRC). */
const LISTED = new Set(['nvda', 'tsla', 'aapl', 'googl', 'msft', 'amzn', 'meta', 'avgo', 'nflx', 'amd', 'coin', 'crcl', 'hood', 'mstr', 'spy', 'qqq']);

async function topStocks(): Promise<CgMarket[]> {
  try {
    const list = await cg<CgMarket[]>('markets', { category: 'tokenized-stock', per_page: '250' });
    // Mais de um emissor por ação (NVDAX, NVDAB, NVDAON...): fica a de maior valor de mercado.
    const seen = new Set<string>();
    return [...list]
      .sort((a, b) => b.market_cap - a.market_cap)
      .filter((m) => m.market_cap > 0 && (m.sparkline_in_7d?.price.length ?? 0) >= 24)
      .filter((m) => {
        const k = m.symbol.toLowerCase().replace(/(on|[xb])$/, '');
        return LISTED.has(k) && !seen.has(k) && !!seen.add(k);
      })
      .slice(0, RWA_STOCKS);
  } catch {
    return []; // sem a categoria, o jogo segue com o Top 100
  }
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
 * wrapped/staked, mais as 5 maiores ações tokenizadas (RWA). Goleiros = ouro tokenizado/BTC; o resto é dividido por volatilidade:
 * os mais calmos defendem, os do meio armam, os explosivos atacam.
 */
export async function loadUniverse(): Promise<Asset[]> {
  const [top, gks, stocks] = await Promise.all([
    cg<CgMarket[]>('markets', { per_page: '100', page: '1' }),
    cg<CgMarket[]>('markets', { ids: GOALKEEPERS.join(','), per_page: '50' }),
    topStocks(),
  ]);
  const rwa = new Set([...GOLD, ...stocks.map((m) => m.id)]);
  const byId = new Map<string, CgMarket>();
  for (const m of [...stocks, ...gks, ...top]) byId.set(m.id, m);
  // Fora também quem quase não oscila (títulos do Tesouro tokenizados, fundos de yield): não é jogo.
  const all = [...byId.values()].filter(
    (m) => GOALKEEPERS.includes(m.id) || rwa.has(m.id) || (!isStable(m) && !EXCLUDE.test(m.id) && dailyVol(m.sparkline_in_7d?.price ?? []) >= 0.003),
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

  return all
    .map((m, i) => {
      return {
        id: m.id,
        symbol: m.symbol.toUpperCase(),
        name: m.name,
        image: m.image,
        position: position.get(m.id)!,
        usd: m.current_price,
        change24h: inputs[i]!.change24h,
        mcap: m.market_cap,
        volume: m.total_volume,
        volatility: vol.get(m.id)!,
        sparkline: m.sparkline_in_7d?.price ?? [],
        risk: riskProfile(vol.get(m.id)!),
        scout: scoutCard(inputs[i]!),
        rwa: rwa.has(m.id),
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
