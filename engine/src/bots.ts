import type { Lineup, Pick } from './lineup.ts';
import { DIVISIONS, FORMATION, WEIGHT_MIN, type DivisionId, type Position } from './rules.ts';

export interface PoolAsset {
  id: string;
  position: Position;
  price: number;
}

/** PRNG determinístico (mulberry32): mesmos bots no navegador e na OrangePi. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** 11 pesos entre WEIGHT_MIN e ~16,5%, somando exatamente 1. */
export function randomWeights(n: number, rand: () => number): number[] {
  const x = Array.from({ length: n }, () => 1 + 1.5 * rand());
  const sx = x.reduce((s, v) => s + v, 0);
  const free = 1 - n * WEIGHT_MIN;
  const w = x.map((v) => Math.round((WEIGHT_MIN + (free * v) / sx) * 10_000) / 10_000);
  w[n - 1] = Math.round((1 - w.slice(0, n - 1).reduce((s, v) => s + v, 0)) * 10_000) / 10_000;
  return w;
}

/**
 * Escalação de bot respeitando formação, teto e orçamento da divisão. Escolhe primeiro os
 * mais baratos que couberem em ordem aleatória, então sempre fecha o orçamento se houver
 * jogadores suficientes no pool.
 */
export function botLineup(clubId: string, pool: PoolAsset[], division: DivisionId, seed: string): Lineup {
  const rand = rng(`${seed}:${clubId}`);
  const div = DIVISIONS[division];
  const allowed = pool.filter((a) => div.maxPrice === null || a.price <= div.maxPrice);
  const chosen: PoolAsset[] = [];
  let spent = 0;
  const positions = Object.keys(FORMATION) as Position[];
  const need = positions.flatMap((pos) => Array.from({ length: FORMATION[pos] }, () => pos));

  // Custo mínimo das vagas restantes (os N mais baratos distintos por posição), sem o candidato.
  const reserveFor = (rest: Position[], candidate: PoolAsset) =>
    positions.reduce((sum, pos) => {
      const slots = rest.filter((p) => p === pos).length;
      const prices = allowed
        .filter((a) => a.position === pos && a !== candidate && !chosen.includes(a))
        .map((a) => a.price)
        .sort((x, y) => x - y)
        .slice(0, slots);
      return sum + (prices.length < slots ? Infinity : prices.reduce((s, p) => s + p, 0));
    }, 0);

  need.forEach((pos, idx) => {
    const rest = need.slice(idx + 1);
    const candidates = shuffle(
      allowed.filter(
        (a) => a.position === pos && !chosen.includes(a) && spent + a.price + reserveFor(rest, a) <= div.budget,
      ),
      rand,
    );
    const pick = candidates[0] ?? allowed.filter((a) => a.position === pos && !chosen.includes(a)).sort((a, b) => a.price - b.price)[0];
    if (!pick) throw new Error(`Pool sem ativos suficientes para ${pos}.`);
    chosen.push(pick);
    spent += pick.price;
  });

  const weights = randomWeights(chosen.length, rand);
  // Bots também apostam na queda: mais comum entre atacantes (voláteis), raro na defesa, nunca no gol.
  const shortOdds: Record<Position, number> = { GK: 0, DEF: 0.05, MID: 0.15, FWD: 0.25 };
  const picks: Pick[] = chosen.map((a, i) => ({
    assetId: a.id,
    position: a.position,
    weight: weights[i]!,
    side: rand() < shortOdds[a.position] ? 'short' : 'long',
  }));
  const attackers = picks.filter((p) => p.position === 'FWD' || p.position === 'MID');
  const captain = attackers[Math.floor(rand() * attackers.length)]!.assetId;
  return { clubId, picks, captain };
}
