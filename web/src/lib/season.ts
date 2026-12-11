import { botLineup, dailyReturns, SEASON, seasonPlayoff, simulateSeason, teamPerformance, type Lineup, type PlayoffResult, type Returns, type SeasonRound } from '@engine';
import { dailyCloses, pool, type Asset } from './market';
import { BOT_IDS, CLUB_IDS, OTHER_CLUBS, toPool, USER_CLUB } from './squad';

/** Outro jogador real da liga compartilhada: id `p:<carteira>` e a escalação salva no servidor. */
export interface SeasonMember {
  id: string;
  lineup: Lineup | null;
}

export interface SeasonData {
  /** Os 28 clubes da liga: o usuário, os jogadores reais e os bots que completam a tabela. */
  clubs: string[];
  rounds: SeasonRound[];
  /** Escalação de cada técnico na temporada: os 28 da Liga 1 e os das outras ligas. */
  lineups: Record<string, Lineup>;
  /** Retornos diários reais (um por rodada dos pontos corridos). */
  returns: Returns[];
  /** Mata-mata final do G-4 (semifinais e final, 2 dias cada) com os 4 dias seguintes. */
  playoff: PlayoffResult;
  from: Date;
  to: Date;
  assets: number;
}

/**
 * Ativos da temporada simulada: os de maior market cap de cada posição + o elenco do usuário.
 * Limita as chamadas de velas diárias à CoinGecko (cerca de 40 ativos em vez de 100).
 */
function seasonPool(assets: Asset[], lineups: Lineup[]): Asset[] {
  const pick = (pos: Asset['position'], n: number) =>
    assets
      .filter((a) => a.position === pos)
      .sort((a, b) => b.mcap - a.mcap)
      .slice(0, n);
  const ids = new Set([...pick('GK', 3), ...pick('DEF', 12), ...pick('MID', 12), ...pick('FWD', 14)].map((a) => a.id));
  for (const l of lineups) l.picks.forEach((p) => ids.add(p.assetId));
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

/** 58 dias reais da CoinGecko (54 rodadas + 4 de mata-mata), alinhados por dia UTC; `offset` recua a janela em dias. */
export async function buildSeason(
  assets: Asset[],
  lineup: Lineup,
  offset: number,
  onProgress: (done: number, total: number) => void,
  members: SeasonMember[] = [],
): Promise<SeasonData> {
  // Escalações de outros jogadores só valem se todos os ativos estiverem no mercado atual.
  const known = new Set(assets.map((a) => a.id));
  const valid = (l: Lineup | null): l is Lineup => !!l && Array.isArray(l.picks) && l.picks.length > 0 && l.picks.every((p) => known.has(p.assetId));
  const league = seasonPool(assets, [lineup, ...members.map((m) => m.lineup).filter(valid)]);
  let done = 0;
  const series = await pool(league, 8, async (a) => {
    const s = await dailyCloses(a.id, 90);
    onProgress(++done, league.length);
    return [a.id, s] as const;
  });

  const day = (t: number) => Math.floor(t / 86_400_000);
  const maps = series.map(([id, s]) => [id, new Map(s.map((c) => [day(c.t), c.close]))] as const);
  const common = [...maps[0]![1].keys()].filter((d) => maps.every(([, m]) => m.has(d))).sort((x, y) => x - y);
  const need = SEASON.rounds + SEASON.playoffDays + 1;
  if (common.length < need) throw new NotEnoughDays(common.length, need);
  const end = common.length - offset;
  const window = common.slice(Math.max(0, end - need), end);
  const closes = Object.fromEntries(maps.map(([id, m]) => [id, window.map((d) => m.get(d)!)]));
  const returns = dailyReturns(closes);

  const p = toPool(league);
  const seed = `temporada-${window[0]}`;
  const lineups: Record<string, Lineup> = { [USER_CLUB]: lineup };
  // Jogadores reais primeiro; os bots completam as vagas até 28 clubes.
  for (const m of members) lineups[m.id] = valid(m.lineup) ? m.lineup : botLineup(m.id, p, seed);
  const bots = BOT_IDS.slice(0, CLUB_IDS.length - 1 - members.length);
  for (const id of bots) lineups[id] = botLineup(id, p, seed);
  for (const c of OTHER_CLUBS) lineups[c.id] = botLineup(c.id, p, seed);
  const clubs = [USER_CLUB, ...members.map((m) => m.id), ...bots];
  const leagueReturns = returns.slice(0, SEASON.rounds);
  const rounds = simulateSeason(clubs, (c) => lineups[c]!, leagueReturns);
  // Mata-mata do G-4 com os 4 dias seguintes; campo neutro.
  const seeds = rounds.at(-1)!.table.slice(0, SEASON.playoff.teams).map((r) => r.clubId);
  const knockout = returns.slice(SEASON.rounds);
  const playoff = seasonPlayoff(seeds, (club, day) => teamPerformance(lineups[club]!, knockout[day]!, 'neutral').ret);
  return { clubs, rounds, lineups, returns: leagueReturns, playoff, from: new Date(window[0]! * 86_400_000), to: new Date(window.at(-1)! * 86_400_000), assets: league.length };
}
