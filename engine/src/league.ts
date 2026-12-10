import type { Lineup } from './lineup.ts';
import { playLeagueMatch, type MatchResult, type Returns } from './match.ts';
import { LEAGUE, POINTS, SEASON } from './rules.ts';

export interface Fixture {
  round: number; // 1..38
  home: string;
  away: string;
}

/**
 * Pontos corridos ida e volta pelo método do círculo: n-1 rodadas de ida e as mesmas
 * n-1 com mando invertido na volta. Mando alternado para ninguém jogar sempre em casa.
 */
export function doubleRoundRobin(clubIds: string[]): Fixture[] {
  if (clubIds.length % 2 !== 0) throw new Error('Número de clubes precisa ser par.');
  const n = clubIds.length;
  const ring = [...clubIds];
  const first: Fixture[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i]!;
      const b = ring[n - 1 - i]!;
      // O fixo (índice 0) alterna mando por rodada; os demais alternam por posição e rodada.
      const swap = i === 0 ? r % 2 === 1 : (i + r) % 2 === 1;
      first.push({ round: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    ring.splice(1, 0, ring.pop()!);
  }
  const second = first.map((f) => ({ round: f.round + (n - 1), home: f.away, away: f.home }));
  return [...first, ...second];
}

export interface PlayedMatch extends Fixture {
  result: MatchResult;
}

export interface StandingRow {
  clubId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  /** Saldo de retorno: soma dos retornos ponderados do clube nas rodadas jogadas. */
  returnSum: number;
}

function emptyRow(clubId: string): StandingRow {
  return { clubId, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, returnSum: 0 };
}

/** Pontos no confronto direto entre a e b. */
function headToHead(a: string, b: string, matches: PlayedMatch[]): number {
  let pa = 0;
  let pb = 0;
  for (const m of matches) {
    if (!((m.home === a && m.away === b) || (m.home === b && m.away === a))) continue;
    const { outcome } = m.result;
    if (outcome === 'draw') {
      pa += POINTS.draw;
      pb += POINTS.draw;
    } else {
      const winner = outcome === 'home' ? m.home : m.away;
      if (winner === a) pa += POINTS.win;
      else pb += POINTS.win;
    }
  }
  return pb - pa;
}

/** Classificação: pontos -> vitórias -> saldo de retorno -> confronto direto. */
export function standings(clubIds: string[], matches: PlayedMatch[]): StandingRow[] {
  const rows = new Map(clubIds.map((id) => [id, emptyRow(id)]));
  for (const m of matches) {
    const h = rows.get(m.home)!;
    const a = rows.get(m.away)!;
    const { homeGoals, awayGoals, outcome } = m.result;
    h.played++;
    a.played++;
    h.goalsFor += homeGoals;
    h.goalsAgainst += awayGoals;
    a.goalsFor += awayGoals;
    a.goalsAgainst += homeGoals;
    h.returnSum += m.result.home.ret;
    a.returnSum += m.result.away.ret;
    if (outcome === 'draw') {
      h.draws++;
      a.draws++;
      h.points += POINTS.draw;
      a.points += POINTS.draw;
    } else {
      const [w, l] = outcome === 'home' ? [h, a] : [a, h];
      w.wins++;
      l.losses++;
      w.points += POINTS.win;
    }
  }
  return [...rows.values()].sort(
    (x, y) =>
      y.points - x.points ||
      y.wins - x.wins ||
      y.returnSum - x.returnSum ||
      headToHead(x.clubId, y.clubId, matches) ||
      x.clubId.localeCompare(y.clubId),
  );
}

export type Zone = 'promotion' | 'relegation' | null;

export function zoneOf(position: number, clubs: number = LEAGUE.clubs, promoted: number = clubs >= SEASON.clubs ? SEASON.promoted : LEAGUE.promoted, relegated: number = clubs >= SEASON.clubs ? SEASON.relegated : LEAGUE.relegated): Zone {
  if (position <= promoted) return 'promotion';
  if (position > clubs - relegated) return 'relegation';
  return null;
}

export interface SeasonRound {
  round: number;
  matches: PlayedMatch[];
  table: StandingRow[];
}

/**
 * Simula a temporada inteira. `returnsByRound[r]` são os retornos diários da rodada r+1
 * (ex.: velas diárias históricas reais). `lineupFor` devolve a escalação de cada clube na
 * rodada, o que permite trocas entre rodadas.
 */
export function simulateSeason(
  clubIds: string[],
  lineupFor: (clubId: string, round: number) => Lineup,
  returnsByRound: Returns[],
): SeasonRound[] {
  const fixtures = doubleRoundRobin(clubIds);
  const totalRounds = fixtures.reduce((m, f) => Math.max(m, f.round), 0);
  if (returnsByRound.length < totalRounds) {
    throw new Error(`São necessárias ${totalRounds} rodadas de retornos, há ${returnsByRound.length}.`);
  }
  const played: PlayedMatch[] = [];
  const out: SeasonRound[] = [];
  for (let r = 1; r <= totalRounds; r++) {
    const returns = returnsByRound[r - 1]!;
    const matches = fixtures
      .filter((f) => f.round === r)
      .map((f) => ({ ...f, result: playLeagueMatch(lineupFor(f.home, r), lineupFor(f.away, r), returns) }));
    played.push(...matches);
    out.push({ round: r, matches, table: standings(clubIds, played) });
  }
  return out;
}

/** Retornos diários (close a close) a partir de séries de fechamento alinhadas por dia. */
export function dailyReturns(closesByAsset: Record<string, number[]>): Returns[] {
  const assets = Object.keys(closesByAsset);
  const len = Math.min(...assets.map((a) => closesByAsset[a]!.length));
  const out: Returns[] = [];
  for (let d = 1; d < len; d++) {
    const r: Returns = {};
    for (const a of assets) {
      const s = closesByAsset[a]!;
      r[a] = s[d]! / s[d - 1]! - 1;
    }
    out.push(r);
  }
  return out;
}
