import { ROUND_CLOSE_UTC_HOUR, SEASON, WORLD_CUP_RULES } from './rules.ts';

/**
 * Calendário anual (UTC):
 * - 5 temporadas, travando no dia 10 de jan/mar/mai/jul/set (fora da virada do ano). Cada uma
 *   tem 28 clubes e 54 rodadas diárias; o principal fica travado na janela de ~60 dias até a
 *   próxima trava, e pode ser sacado após a liquidação ou seguir para a temporada seguinte;
 * - rodadas fecham à 00:00 UTC: a escalação salva até lá joga a rodada daquele dia;
 * - de 10/nov em diante, no lugar de uma 6ª temporada: Mundial, com os 32 melhores do ano
 *   (classificação ponderada) em mata-mata direto, cada fase com 7 rodadas diárias.
 */
export const CALENDAR = {
  seasonStartMonths: [0, 2, 4, 6, 8],
  worldCupStartMonth: 10,
} as const;

export interface SeasonWindow {
  index: number;
  /** Dia do travamento e da 1ª rodada (00:00 UTC). */
  lock: Date;
  /** Dia da última rodada. */
  lastRound: Date;
  /** Apuração dos prêmios (settle on-chain): dia seguinte à última rodada. */
  settle: Date;
  /** Fim da janela de trava: próxima trava (ou o início do Mundial). */
  windowEnd: Date;
}

export interface WorldCupStage {
  id: 'r32' | 'r16' | 'qf' | 'sf' | 'final';
  start: Date;
  end: Date;
}

const DAY = 86_400_000;
const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d, ROUND_CLOSE_UTC_HOUR));

export function seasonCalendar(year: number): {
  seasons: SeasonWindow[];
  worldCup: { start: Date; stages: WorldCupStage[]; prizes: Date; end: Date };
} {
  const starts = CALENDAR.seasonStartMonths.map((m) => utc(year, m, SEASON.lockDay));
  const wcStart = utc(year, CALENDAR.worldCupStartMonth, SEASON.lockDay);
  const seasons = starts.map((lock, i) => {
    const lastRound = new Date(lock.getTime() + (SEASON.rounds - 1) * DAY);
    return { index: i + 1, lock, lastRound, settle: new Date(lastRound.getTime() + DAY), windowEnd: starts[i + 1] ?? wcStart };
  });
  const ids: WorldCupStage['id'][] = ['r32', 'r16', 'qf', 'sf', 'final'];
  const stages = ids.map((id, i) => {
    const start = new Date(wcStart.getTime() + i * WORLD_CUP_RULES.tieDays * DAY);
    return { id, start, end: new Date(start.getTime() + (WORLD_CUP_RULES.tieDays - 1) * DAY) };
  });
  const prizes = new Date(stages.at(-1)!.end.getTime() + DAY);
  return { seasons, worldCup: { start: wcStart, stages, prizes, end: utc(year, 11, 31) } };
}

/** Em que fase do calendário está uma data. */
export function calendarPhase(date: Date): { phase: 'season' | 'settlement' | 'world_cup' | 'off_season'; season?: SeasonWindow } {
  const year = date.getUTCFullYear();
  const { seasons, worldCup } = seasonCalendar(year);
  const t = date.getTime();
  if (t >= worldCup.start.getTime() && t <= worldCup.prizes.getTime() + DAY - 1) return { phase: 'world_cup' };
  for (const s of seasons) {
    if (t >= s.lock.getTime() && t < s.settle.getTime()) return { phase: 'season', season: s };
    if (t >= s.settle.getTime() && t < s.windowEnd.getTime()) return { phase: 'settlement', season: s };
  }
  // Antes da 1ª trava do ano ou depois do Mundial: pausa, a próxima temporada é a 1ª de jan/10.
  const next = seasons.find((s) => s.lock.getTime() > t) ?? seasonCalendar(year + 1).seasons[0]!;
  return { phase: 'off_season', season: next };
}

/**
 * Fechamento da rodada: qual rodada uma escalação salva em `saved` disputa. Tudo o que estiver
 * salvo até a 00:00 UTC joga a rodada que começa nesse instante.
 */
export function roundForLineup(saved: Date): { closesAt: Date; playsOn: Date } {
  const d = new Date(Date.UTC(saved.getUTCFullYear(), saved.getUTCMonth(), saved.getUTCDate() + 1, ROUND_CLOSE_UTC_HOUR));
  return { closesAt: d, playsOn: d };
}
