import { DIVISIONS, FORMATION, SQUAD_SIZE, WEIGHT_MAX, WEIGHT_MIN, type DivisionId, type Position } from './rules.ts';

export interface Pick {
  assetId: string;
  position: Position;
  /** Fração do time, 0..1. A soma dos 11 pesos deve ser 1. */
  weight: number;
}

export interface Lineup {
  clubId: string;
  picks: Pick[];
  /** assetId do capitão (precisa estar entre os picks). */
  captain: string;
}

/** Passe em C$ por assetId, para validar orçamento e teto da divisão. */
export type PriceTable = Record<string, number>;

const EPS = 1e-6;

/** Retorna a lista de erros (vazia = escalação válida). */
export function validateLineup(lineup: Lineup, division?: DivisionId, prices?: PriceTable): string[] {
  const errors: string[] = [];
  const { picks } = lineup;

  if (picks.length !== SQUAD_SIZE) errors.push(`O time precisa de ${SQUAD_SIZE} ativos (tem ${picks.length}).`);

  for (const pos of Object.keys(FORMATION) as Position[]) {
    const n = picks.filter((p) => p.position === pos).length;
    if (n !== FORMATION[pos]) errors.push(`Posição ${pos}: precisa de ${FORMATION[pos]}, tem ${n}.`);
  }

  const ids = new Set(picks.map((p) => p.assetId));
  if (ids.size !== picks.length) errors.push('Ativo repetido no elenco.');
  if (!ids.has(lineup.captain)) errors.push('O capitão precisa estar no elenco.');

  for (const p of picks) {
    if (p.weight < WEIGHT_MIN - EPS || p.weight > WEIGHT_MAX + EPS) {
      errors.push(`${p.assetId}: peso ${(p.weight * 100).toFixed(1)}% fora de ${WEIGHT_MIN * 100}%–${WEIGHT_MAX * 100}%.`);
    }
  }
  const total = picks.reduce((s, p) => s + p.weight, 0);
  if (Math.abs(total - 1) > 1e-4) errors.push(`Os pesos somam ${(total * 100).toFixed(2)}%, precisam somar 100%.`);

  if (division && prices) {
    const div = DIVISIONS[division];
    let cost = 0;
    for (const p of picks) {
      const price = prices[p.assetId];
      if (price === undefined) {
        errors.push(`${p.assetId}: sem passe precificado.`);
        continue;
      }
      cost += price;
      if (div.maxPrice !== null && price > div.maxPrice) {
        errors.push(`${p.assetId}: passe C$ ${price} acima do teto C$ ${div.maxPrice} da ${div.name}.`);
      }
    }
    if (cost > div.budget + EPS) errors.push(`Custo C$ ${cost.toFixed(1)} acima do orçamento C$ ${div.budget}.`);
  }
  return errors;
}

/**
 * Forma canônica da escalação: mesmos ativos, posições, pesos (0,01% de precisão) e capitão
 * produzem a mesma string, independente da ordem. Base do Empate Espelho e do blind lock.
 */
export function canonicalLineup(lineup: Lineup): string {
  const picks = [...lineup.picks]
    .map((p) => `${p.position}:${p.assetId}:${Math.round(p.weight * 10_000)}`)
    .sort();
  return `${picks.join('|')}#C:${lineup.captain}`;
}

export function isMirror(a: Lineup, b: Lineup): boolean {
  return canonicalLineup(a) === canonicalLineup(b);
}

/** Compromisso do blind lock: sha256(canônica + salt), em hex. Funciona no navegador e no Node. */
export async function commitLineup(lineup: Lineup, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${canonicalLineup(lineup)}~${salt}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyCommit(lineup: Lineup, salt: string, commit: string): Promise<boolean> {
  return (await commitLineup(lineup, salt)) === commit;
}
