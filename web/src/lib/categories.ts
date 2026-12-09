import { cg, pool } from './market';

/** Tipos de cripto pela taxonomia da CoinGecko, do mais específico ao mais genérico. */
export const CATEGORIES = [
  'tokenized-gold',
  'meme-token',
  'artificial-intelligence',
  'real-world-assets-rwa',
  'depin',
  'gaming',
  'privacy-coins',
  'exchange-based-tokens',
  'decentralized-finance-defi',
  'layer-2',
  'layer-1',
] as const;
export type Category = (typeof CATEGORIES)[number] | 'other';

const KEY = 'antibet:categories:v1';
const TTL = 12 * 3600_000;

/** Mapa assetId → tipo. Uma chamada /coins/markets?category=… por tipo, com cache de 12h. */
export async function loadCategories(): Promise<Map<string, Category>> {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { t: number; map: [string, Category][] } | null;
    if (c && Date.now() - c.t < TTL) return new Map(c.map);
  } catch {
    /* cache corrompido: busca de novo */
  }
  const lists = await pool([...CATEGORIES], 4, async (cat) => {
    try {
      return [cat, (await cg<{ id: string }[]>('markets', { category: cat, per_page: '250' })).map((m) => m.id)] as const;
    } catch {
      return [cat, [] as string[]] as const;
    }
  });
  const map = new Map<string, Category>();
  // A ordem de CATEGORIES decide: uma memecoin que também é L1 fica como memecoin.
  for (const [cat, ids] of lists) for (const id of ids) if (!map.has(id)) map.set(id, cat);
  localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), map: [...map] }));
  return map;
}
