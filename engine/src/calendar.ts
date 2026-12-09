import { LEAGUE } from './rules.ts';

/**
 * Calendário anual (UTC):
 * - 6 temporadas bimestrais: no dia 1º de jan/mar/mai/jul/set/nov os técnicos travam a poupança e
 *   são distribuídos nas divisões (ranking geral + saldo travado); seguem 38 rodadas diárias;
 * - depois de cada temporada: apuração dos prêmios e formação das ligas da próxima;
 * - dezembro, após a última temporada: Copa do Mundo com os 32 melhores do ranking do ano
 *   (8 grupos de 4, os 2 primeiros de cada grupo vão ao mata-mata de 16).
 */
export const CALENDAR = {
  seasonStartMonths: [0, 2, 4, 6, 8, 10],
  worldCup: { qualifiers: 32, groups: 8, groupSize: 4, advancePerGroup: 2 },
} as const;

export interface SeasonWindow {
  index: number;
  /** Dia do travamento e da 1ª rodada. */
  lock: Date;
  /** Dia da última rodada. */
  lastRound: Date;
  /** Apuração dos prêmios: dia seguinte à última rodada. */
  settle: Date;
  /** Próximo travamento (formação da liga seguinte acontece até lá). */
  nextLock: Date | null;
}

const DAY = 86_400_000;
const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d));

export function seasonCalendar(year: number): { seasons: SeasonWindow[]; worldCup: { start: Date; end: Date } } {
  const starts = CALENDAR.seasonStartMonths.map((m) => utc(year, m));
  const seasons = starts.map((lock, i) => {
    const lastRound = new Date(lock.getTime() + (LEAGUE.rounds - 1) * DAY);
    return { index: i + 1, lock, lastRound, settle: new Date(lastRound.getTime() + DAY), nextLock: starts[i + 1] ?? null };
  });
  const last = seasons.at(-1)!;
  // A Copa começa no dia seguinte à apuração da última temporada e termina em 31/12.
  return { seasons, worldCup: { start: new Date(last.settle.getTime() + DAY), end: utc(year, 11, 31) } };
}

/** Em que fase do calendário está uma data. */
export function calendarPhase(date: Date): { phase: 'season' | 'formation' | 'world_cup'; season?: SeasonWindow } {
  const { seasons, worldCup } = seasonCalendar(date.getUTCFullYear());
  const t = date.getTime();
  if (t >= worldCup.start.getTime()) return { phase: 'world_cup' };
  for (const s of seasons) {
    if (t >= s.lock.getTime() && t < s.lastRound.getTime() + DAY) return { phase: 'season', season: s };
  }
  const next = seasons.find((s) => s.lock.getTime() > t);
  return { phase: 'formation', season: next };
}
