import type { Lineup } from '../src/lineup.ts';
import type { PoolAsset } from '../src/bots.ts';

export const team = (clubId: string, captain = 'f1', prefix = ''): Lineup => ({
  clubId,
  captain: prefix + captain,
  picks: [
    { assetId: prefix + 'gk', position: 'GK', weight: 0.1 },
    ...['d1', 'd2', 'd3'].map((id) => ({ assetId: prefix + id, position: 'DEF' as const, weight: 0.1 })),
    ...['m1', 'm2', 'm3'].map((id) => ({ assetId: prefix + id, position: 'MID' as const, weight: 0.1 })),
    { assetId: prefix + 'f1', position: 'FWD', weight: 0.1 },
    { assetId: prefix + 'f2', position: 'FWD', weight: 0.1 },
    { assetId: prefix + 'f3', position: 'FWD', weight: 0.05 },
    { assetId: prefix + 'f4', position: 'FWD', weight: 0.05 },
  ],
});

export const flat = (ids: string[], r: number) => Object.fromEntries(ids.map((id) => [id, r]));
export const IDS = ['gk', 'd1', 'd2', 'd3', 'm1', 'm2', 'm3', 'f1', 'f2', 'f3', 'f4'];

export const pool: PoolAsset[] = [
  ...Array.from({ length: 4 }, (_, i) => ({ id: `gk${i}`, position: 'GK' as const, price: 8 + i })),
  ...Array.from({ length: 10 }, (_, i) => ({ id: `def${i}`, position: 'DEF' as const, price: 6 + i })),
  ...Array.from({ length: 10 }, (_, i) => ({ id: `mid${i}`, position: 'MID' as const, price: 7 + i })),
  ...Array.from({ length: 14 }, (_, i) => ({ id: `fwd${i}`, position: 'FWD' as const, price: 5 + i })),
];
