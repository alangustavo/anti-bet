// Cliente da liga compartilhada (proxy/league.php): perfis, liga aberta por faixa, membros,
// trava de fechamento e resultado. O on-chain continua sendo a fonte da verdade do dinheiro.
import type { Lineup } from '@engine';
import type { WalletAuth } from './profile';

const API = import.meta.env.VITE_API ?? '/api';

export interface Member {
  address: string;
  team: string | null;
  lineup?: Lineup | null;
}

export interface LeagueResult {
  /** Classificação final (time, endereço do dono quando é jogador real, pontos). */
  table: { team: string; address?: string; pts: number }[];
  /** Pódio do mata-mata (nomes) e o prêmio de cada jogador real, em lamports. */
  podium: string[];
  prizes: Record<string, number>;
  principal: number;
  yieldLamports: number;
  sigs: Record<string, string>;
  from: string;
  to: string;
}

export interface SharedLeague {
  id: string;
  tier: string;
  status: 'open' | 'closing' | 'closed';
  members: Member[];
  closer: Member | null;
  result: LeagueResult | null;
}

export interface LeagueState {
  profile: { team: string; lineup: Lineup | null } | null;
  open: Record<string, SharedLeague>;
  /** Liga em que a carteira está e que ainda não fechou. */
  mine: SharedLeague | null;
  /** Última liga fechada em que a carteira jogou. */
  last: SharedLeague | null;
}

/** Evento disparado quando o servidor recusa o login salvo: o app pede nova assinatura. */
export const AUTH_EXPIRED = 'antibet:auth-expired';

async function call<T>(op: string, auth: WalletAuth, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${API}/league.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, auth, ...body }),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) {
    window.dispatchEvent(new Event(AUTH_EXPIRED));
    throw new Error('Seu login expirou. Assine de novo para continuar.');
  }
  if (!res.ok) throw new Error(json.error ?? `league ${op}: ${res.status}`);
  return json;
}

export async function leagueState(address: string): Promise<LeagueState> {
  const res = await fetch(`${API}/league.php?op=state&address=${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error(`league state: ${res.status}`);
  return (await res.json()) as LeagueState;
}

export const saveProfile = (auth: WalletAuth, team: string, lineup: Lineup | null) => call<{ ok: true }>('profile', auth, { team, lineup });
export const registerLeague = (auth: WalletAuth, tier: number, leagueId: bigint) =>
  call<{ leagueId: string }>('register', auth, { tier: String(tier), leagueId: leagueId.toString() });
export const joinLeague = (auth: WalletAuth, leagueId: string, tx: string) => call<{ ok: true; league: SharedLeague }>('join', auth, { leagueId, tx });
export const claimLeague = (auth: WalletAuth, leagueId: string) => call<{ ok: boolean; league: SharedLeague }>('claim', auth, { leagueId });
export const releaseLeague = (auth: WalletAuth, leagueId: string) => call<{ ok: true }>('release', auth, { leagueId });
export const closeLeague = (auth: WalletAuth, leagueId: string, result: LeagueResult) => call<{ ok: true }>('close', auth, { leagueId, result });

/** Id do clube de um jogador real na simulação (o próprio usuário continua USER_CLUB). */
export const playerClubId = (address: string) => `p:${address}`;
export const addressOfClub = (clubId: string) => (clubId.startsWith('p:') ? clubId.slice(2) : null);
