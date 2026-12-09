import { botLineup, dailyReturns, DIVISIONS, LEAGUE, simulateSeason, type Lineup, type Returns, type SeasonRound } from '@engine';
import { dailyCloses, pool, type Asset } from './market';
import { BOT_IDS, CLUB_IDS, OTHER_CLUBS, toPool, USER_CLUB } from './squad';

export interface SeasonData {
  rounds: SeasonRound[];
  /** Escalação de cada técnico na temporada: os 20 da Liga 1 e os das outras ligas. */
  lineups: Record<string, Lineup>;
  /** Retornos diários reais (um por rodada). */
  returns: Returns[];
  from: Date;
  to: Date;
  assets: number;
}

/** Ativos da liga: goleiros + os mais baratos de cada linha (para os bots caberem no orçamento) + o elenco do usuário. */
function seasonPool(assets: Asset[], lineup: Lineup): Asset[] {
  const cap = DIVISIONS.D.maxPrice ?? Infinity;
  const pick = (pos: Asset['position'], n: number) =>
    assets
      .filter((a) => a.position === pos)
      .sort((a, b) => (a.price <= cap ? 0 : 1) - (b.price <= cap ? 0 : 1) || a.price - b.price)
      .slice(0, n);
  const ids = new Set([...pick('GK', 3), ...pick('DEF', 12), ...pick('MID', 12), ...pick('FWD', 14)].map((a) => a.id));
  lineup.picks.forEach((p) => ids.add(p.assetId));
  return assets.filter((a) => ids.has(a.id));
}

export class NotEnoughDays extends Error {
  readonly have: number;
  readonly need: number;
  constructor(have: number, need: number) {
    super(`not enough days: ${have}/${need}`);
    this.have = have;
    this.need = need;
  }
}

/** 38 dias reais da CoinGecko, alinhados por dia UTC; `offset` recua a janela em dias. */
export async function buildSeason(assets: Asset[], lineup: Lineup, offset: number, onProgress: (done: number, total: number) => void): Promise<SeasonData> {
  const league = seasonPool(assets, lineup);
  let done = 0;
  const series = await pool(league, 8, async (a) => {
    const s = await dailyCloses(a.id, 90);
    onProgress(++done, league.length);
    return [a.id, s] as const;
  });

  const day = (t: number) => Math.floor(t / 86_400_000);
  const maps = series.map(([id, s]) => [id, new Map(s.map((c) => [day(c.t), c.close]))] as const);
  const common = [...maps[0]![1].keys()].filter((d) => maps.every(([, m]) => m.has(d))).sort((x, y) => x - y);
  const need = LEAGUE.rounds + 1;
  if (common.length < need) throw new NotEnoughDays(common.length, need);
  const end = common.length - offset;
  const window = common.slice(Math.max(0, end - need), end);
  const closes = Object.fromEntries(maps.map(([id, m]) => [id, window.map((d) => m.get(d)!)]));
  const returns = dailyReturns(closes);

  const p = toPool(league);
  const seed = `temporada-${window[0]}`;
  const lineups: Record<string, Lineup> = { [USER_CLUB]: lineup };
  for (const id of BOT_IDS) lineups[id] = botLineup(id, p, 'D', seed);
  for (const c of OTHER_CLUBS) lineups[c.id] = botLineup(c.id, p, 'D', seed);
  const rounds = simulateSeason(CLUB_IDS, (c) => lineups[c]!, returns);
  return { rounds, lineups, returns, from: new Date(window[0]! * 86_400_000), to: new Date(window.at(-1)! * 86_400_000), assets: league.length };
}
