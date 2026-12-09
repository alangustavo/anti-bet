import { PRICE_MAX, PRICE_MIN } from './rules.ts';

/**
 * Entrada de mercado de um ativo, normalizada a partir da CoinGecko
 * (/coins/markets para moedas e ações tokenizadas, /onchain/... para pools da cauda longa).
 * Nunca usa o preço unitário: só tamanho, fase e risco (evita o "unit bias").
 */
export interface MarketInput {
  id: string;
  /** Market cap ou FDV em USD; para pools sem mcap, a liquidez do pool. */
  size: number;
  /** Variação 24h em fração (0.05 = +5%). */
  change24h: number;
  volume24h: number;
  /** Liquidez (pools) ou market cap (moedas): denominador do índice Volume/Liquidez. */
  liquidity: number;
  /** Volatilidade diária: desvio-padrão dos retornos diários (fração). */
  volatility: number;
}

export interface PriceBreakdown {
  id: string;
  price: number;
  base: number;
  phase: number;
  vol: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Passe (C$) = Base de Mercado + Fase Atual + Volatilidade, entre C$ 5 e C$ 50.
 * - Base (0–30): log(tamanho) dentro do universo, com curva convexa: só os gigantes ficam caros,
 *   o que deixa barganhas suficientes para o orçamento da Série D (C$ 100 / teto C$ 12).
 * - Fase (0–4,5): momentum 24h (percentil no universo) e giro Volume/Liquidez. Em alta e negociado = caro.
 * - Volatilidade (0–4): ativos explosivos pedem prêmio de risco.
 * Cada parcela é relativa ao universo da rodada, então o mercado sempre tem barganhas.
 */
export function priceUniverse(assets: MarketInput[]): PriceBreakdown[] {
  if (assets.length === 0) return [];
  const logs = assets.map((a) => Math.log10(Math.max(a.size, 1)));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  // Momentum em percentil dentro do universo: num dia em que o mercado todo sobe, os passes não
  // inflacionam juntos (senão o XI mais barato pode estourar o orçamento da divisão).
  const order = assets.map((a, i) => [a.change24h, i] as const).sort((x, y) => x[0] - y[0]);
  const pctl = new Array<number>(assets.length);
  order.forEach(([, i], rank) => (pctl[i] = assets.length > 1 ? rank / (assets.length - 1) : 0.5));
  return assets.map((a, i) => {
    const sizeScore = hi > lo ? (logs[i]! - lo) / (hi - lo) : 0.5;
    const base = 30 * sizeScore ** 2.5;
    const momentum = pctl[i]!; // 0..1
    const turnover = clamp(volumeLiquidity(a) / 2, 0, 1); // giro de 2x ou mais = teto
    const phase = 3 * momentum + 1.5 * turnover;
    const vol = 4 * clamp(a.volatility / 0.1, 0, 1); // 10% de desvio diário = teto
    const price = clamp(Math.round((PRICE_MIN + base + phase + vol) * 2) / 2, PRICE_MIN, PRICE_MAX);
    return { id: a.id, price, base, phase, vol };
  });
}

export function volumeLiquidity(a: Pick<MarketInput, 'volume24h' | 'liquidity'>): number {
  return a.liquidity > 0 ? a.volume24h / a.liquidity : 0;
}

/** Desvio-padrão dos retornos de uma série de fechamentos. */
export function stdevReturns(closes: number[]): number {
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) r.push(closes[i]! / closes[i - 1]! - 1);
  if (r.length < 2) return 0;
  const m = r.reduce((s, x) => s + x, 0) / r.length;
  return Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1));
}

export type RiskProfile = 'Defensivo' | 'Equilibrado' | 'Artilheiro Explosivo';

export function riskProfile(volatility: number): RiskProfile {
  if (volatility < 0.025) return 'Defensivo';
  if (volatility < 0.06) return 'Equilibrado';
  return 'Artilheiro Explosivo';
}

export type VolumeLiquidityLevel = 'thin' | 'healthy' | 'hot' | 'extreme';
export type ScoutTip = 'chasing_top' | 'falling_knife' | 'defensive' | 'explosive' | 'diversify';

export interface ScoutCard {
  id: string;
  price: number;
  risk: RiskProfile;
  volumeLiquidity: number;
  /** Código do nível de giro (para traduzir). */
  vlLevel: VolumeLiquidityLevel;
  volumeLiquidityText: string;
  /** Código da dica educativa (para traduzir). */
  tipKey: ScoutTip;
  tip: string;
}

/** Ficha de Scout Educativa (a sparkline vem dos dados OHLC no front). */
export function scoutCard(a: MarketInput, price: number): ScoutCard {
  const vl = volumeLiquidity(a);
  const risk = riskProfile(a.volatility);
  let volumeLiquidityText: string;
  const vlLevel: VolumeLiquidityLevel = vl < 0.05 ? 'thin' : vl < 0.5 ? 'healthy' : vl < 2 ? 'hot' : 'extreme';
  if (vl < 0.05) volumeLiquidityText = 'Pouco negociado para o tamanho: preço estável, mas pode ser difícil sair rápido.';
  else if (vl < 0.5) volumeLiquidityText = 'Giro saudável: há compradores e vendedores suficientes para o tamanho do ativo.';
  else if (vl < 2) volumeLiquidityText = 'Muito negociado hoje: atenção do mercado, movimentos podem ser rápidos.';
  else volumeLiquidityText = 'Giro extremo: o volume do dia supera a liquidez várias vezes. Sinal de euforia ou especulação.';

  let tip: string;
  const tipKey: ScoutTip =
    a.change24h > 0.15
      ? 'chasing_top'
      : a.change24h < -0.15
        ? 'falling_knife'
        : risk === 'Defensivo'
          ? 'defensive'
          : risk === 'Artilheiro Explosivo'
            ? 'explosive'
            : 'diversify';
  if (a.change24h > 0.15) tip = 'Subiu muito em 24h: quem chega tarde no hype costuma pagar o topo.';
  else if (a.change24h < -0.15) tip = 'Caiu forte em 24h: queda não é barganha automática, veja se a liquidez continua lá.';
  else if (risk === 'Defensivo') tip = 'Ativo defensivo protege o time em dias ruins, mas raramente decide o jogo.';
  else if (risk === 'Artilheiro Explosivo') tip = 'Alta volatilidade funciona nos dois sentidos: pode fazer 3 gols ou um gol contra.';
  else tip = 'Diversificar entre perfis de risco reduz a chance de um único ativo afundar o time.';

  return { id: a.id, price, risk, volumeLiquidity: vl, vlLevel, volumeLiquidityText, tipKey, tip };
}
