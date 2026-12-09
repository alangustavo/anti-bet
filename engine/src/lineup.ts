import { DIVISIONS, FORMATION, SQUAD_SIZE, WEIGHT_MAX, WEIGHT_MIN, type DivisionId, type Position } from './rules.ts';

export type Side = 'long' | 'short';

export interface Pick {
  assetId: string;
  position: Position;
  /** long ganha quando o ativo sobe; short ganha quando ele cai. Padrão: long. */
  side?: Side;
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

export const sideOf = (p: Pick): Side => p.side ?? 'long';

/** Retorno do ativo na direção escolhida: short inverte o sinal. */
export const signedReturn = (p: Pick, r: number) => (sideOf(p) === 'short' ? -r : r);

export type LineupErrorCode = 'size' | 'formation' | 'duplicate' | 'captain' | 'weight' | 'sum' | 'unpriced' | 'cap' | 'budget';

export interface LineupError {
  code: LineupErrorCode;
  /** Ativo ou posição envolvida. */
  subject?: string;
  value?: number;
  limit?: number;
  /** Mensagem pronta em português. */
  message: string;
}

/** Retorna a lista de erros (vazia = escalação válida). */
export function validateLineup(lineup: Lineup, division?: DivisionId, prices?: PriceTable): LineupError[] {
  const errors: LineupError[] = [];
  const { picks } = lineup;

  if (picks.length !== SQUAD_SIZE) {
    errors.push({ code: 'size', value: picks.length, limit: SQUAD_SIZE, message: `O time precisa de ${SQUAD_SIZE} ativos (tem ${picks.length}).` });
  }

  for (const pos of Object.keys(FORMATION) as Position[]) {
    const n = picks.filter((p) => p.position === pos).length;
    if (n !== FORMATION[pos]) {
      errors.push({ code: 'formation', subject: pos, value: n, limit: FORMATION[pos], message: `Posição ${pos}: precisa de ${FORMATION[pos]}, tem ${n}.` });
    }
  }

  const ids = new Set(picks.map((p) => p.assetId));
  if (ids.size !== picks.length) errors.push({ code: 'duplicate', message: 'Ativo repetido no elenco.' });
  if (!ids.has(lineup.captain)) errors.push({ code: 'captain', message: 'O capitão precisa estar no elenco.' });

  for (const p of picks) {
    if (p.weight < WEIGHT_MIN - EPS || p.weight > WEIGHT_MAX + EPS) {
      errors.push({
        code: 'weight',
        subject: p.assetId,
        value: p.weight,
        message: `${p.assetId}: peso ${(p.weight * 100).toFixed(1)}% fora de ${WEIGHT_MIN * 100}%–${WEIGHT_MAX * 100}%.`,
      });
    }
  }
  const total = picks.reduce((s, p) => s + p.weight, 0);
  if (Math.abs(total - 1) > 1e-4) {
    errors.push({ code: 'sum', value: total, message: `Os pesos somam ${(total * 100).toFixed(2)}%, precisam somar 100%.` });
  }

  if (division && prices) {
    const div = DIVISIONS[division];
    let cost = 0;
    for (const p of picks) {
      const price = prices[p.assetId];
      if (price === undefined) {
        errors.push({ code: 'unpriced', subject: p.assetId, message: `${p.assetId}: sem passe precificado.` });
        continue;
      }
      cost += price;
      if (div.maxPrice !== null && price > div.maxPrice) {
        errors.push({
          code: 'cap',
          subject: p.assetId,
          value: price,
          limit: div.maxPrice,
          message: `${p.assetId}: passe C$ ${price} acima do teto C$ ${div.maxPrice} da ${div.name}.`,
        });
      }
    }
    if (cost > div.budget + EPS) {
      errors.push({ code: 'budget', value: cost, limit: div.budget, message: `Custo C$ ${cost.toFixed(1)} acima do orçamento C$ ${div.budget}.` });
    }
  }
  return errors;
}

/**
 * Forma canônica da escalação: mesmos ativos, posições, pesos (0,01% de precisão) e capitão
 * produzem a mesma string, independente da ordem. Base do Empate Espelho e do blind lock.
 */
export function canonicalLineup(lineup: Lineup): string {
  // A direção (long/short) faz parte da escalação: mesmo time com direções diferentes não é espelho.
  const picks = [...lineup.picks]
    .map((p) => `${p.position}:${p.assetId}:${sideOf(p) === 'short' ? 'S' : 'L'}:${Math.round(p.weight * 10_000)}`)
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
