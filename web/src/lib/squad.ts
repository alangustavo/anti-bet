import { botLineup, DIVISIONS, sideOf, WEIGHT_MAX, WEIGHT_MIN, type DivisionId, type Lineup, type PoolAsset } from '@engine';
import type { Asset } from './market';

export const USER_CLUB = 'anti-bet-fc';

/** Ids dos clubes; os nomes vêm do i18n (useI18n().club). */
export const CLUB_IDS = [USER_CLUB, ...Array.from({ length: 19 }, (_, i) => `b${i + 1}`)];

/**
 * Técnicos de outras ligas da Série D (vitrine do patrocínio e convidados da Copa do Dia).
 * A nossa liga é a Liga 1; estes jogam as ligas 2 a 5, três por liga.
 */
export const OTHER_CLUBS: { id: string; league: number }[] = Array.from({ length: 12 }, (_, i) => ({ id: `x${i + 1}`, league: 2 + Math.floor(i / 3) }));
export const ALL_COACHES = [...CLUB_IDS, ...OTHER_CLUBS.map((c) => c.id)];
export const leagueOf = (id: string) => OTHER_CLUBS.find((c) => c.id === id)?.league ?? 1;

export const CLUB_COLORS: Record<string, string> = Object.fromEntries(
  ALL_COACHES.map((id, i) => [id, `hsl(${(i * 137.5) % 360} 70% 60%)`]),
);

export const BOT_IDS = CLUB_IDS.filter((id) => id !== USER_CLUB);

export function toPool(assets: Asset[]): PoolAsset[] {
  return assets.map((a) => ({ id: a.id, position: a.position, price: a.price }));
}

/** Escalação automática para o usuário (mesmo algoritmo dos bots, semente nova a cada clique). */
export function autoLineup(assets: Asset[], division: DivisionId = 'D', seed = String(Date.now())): Lineup {
  return botLineup(USER_CLUB, toPool(assets), division, seed);
}

export function lineupCost(lineup: Lineup, assets: Map<string, Asset>): number {
  return lineup.picks.reduce((s, p) => s + (assets.get(p.assetId)?.price ?? 0), 0);
}

export function budgetOf(division: DivisionId): number {
  return DIVISIONS[division].budget;
}

/**
 * Muda o peso de um ativo e redistribui a diferença entre os outros, proporcionalmente,
 * respeitando os limites de 3%–20%. A soma continua 100%.
 */
export function setWeight(lineup: Lineup, assetId: string, target: number): Lineup {
  const w = Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, target));
  const picks = lineup.picks.map((p) => ({ ...p }));
  const me = picks.find((p) => p.assetId === assetId)!;
  me.weight = w;
  let others = picks.filter((p) => p !== me);
  for (let iter = 0; iter < 20; iter++) {
    const sum = picks.reduce((s, p) => s + p.weight, 0);
    const diff = 1 - sum;
    if (Math.abs(diff) < 1e-9) break;
    const movable = others.filter((p) => (diff > 0 ? p.weight < WEIGHT_MAX : p.weight > WEIGHT_MIN));
    if (!movable.length) {
      me.weight += diff; // ninguém mais absorve: o próprio ativo cede
      break;
    }
    const base = movable.reduce((s, p) => s + (diff > 0 ? WEIGHT_MAX - p.weight : p.weight - WEIGHT_MIN), 0);
    for (const p of movable) {
      const room = diff > 0 ? WEIGHT_MAX - p.weight : p.weight - WEIGHT_MIN;
      p.weight += diff * (room / base);
      p.weight = Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, p.weight));
    }
    others = picks.filter((p) => p !== me);
  }
  // Arredonda a 0,01% e joga a poeira no maior peso.
  for (const p of picks) p.weight = Math.round(p.weight * 10_000) / 10_000;
  const dust = 1 - picks.reduce((s, p) => s + p.weight, 0);
  const biggest = picks.reduce((a, b) => (b.weight > a.weight ? b : a));
  biggest.weight = Math.round((biggest.weight + dust) * 10_000) / 10_000;
  return { ...lineup, picks };
}

/** Alterna long/short de um ativo. */
export function toggleSide(lineup: Lineup, assetId: string): Lineup {
  return {
    ...lineup,
    picks: lineup.picks.map((p) => (p.assetId === assetId ? { ...p, side: sideOf(p) === 'short' ? 'long' : 'short' } : p)),
  };
}

export function sideCount(lineup: Lineup): { long: number; short: number } {
  const short = lineup.picks.filter((p) => sideOf(p) === 'short').length;
  return { long: lineup.picks.length - short, short };
}

export function swapAsset(lineup: Lineup, outId: string, incoming: Asset): Lineup {
  const picks = lineup.picks.map((p) => (p.assetId === outId ? { ...p, assetId: incoming.id } : p));
  const captain = lineup.captain === outId ? incoming.id : lineup.captain;
  return { ...lineup, picks, captain };
}

const KEY = 'antibet:lineup:v1';
export function saveLineup(l: Lineup) {
  localStorage.setItem(KEY, JSON.stringify(l));
}
export function loadLineup(): Lineup | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Lineup) : null;
  } catch {
    return null;
  }
}

export const fmtPct = (r: number, digits = 2) => `${r >= 0 ? '+' : ''}${(r * 100).toFixed(digits)}%`;
export const fmtUsd = (v: number) =>
  v >= 1 ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }) : `$${v.toPrecision(3)}`;
