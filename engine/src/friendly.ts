import { signedReturn, type Lineup } from './lineup.ts';
import { mvpAndAnchor, teamPerformance, type PickContribution, type Returns } from './match.ts';
import { FRIENDLY } from './rules.ts';

export type TeamSide = 'A' | 'B';
export type FriendlyEventKind = 'goal' | 'var' | 'sprint' | 'save' | 'own_goal' | 'kickoff' | 'final';

export interface FriendlyEvent {
  kind: FriendlyEventKind;
  side?: TeamSide;
  /** Segundos desde o apito inicial. */
  t: number;
  assetId?: string;
  /** Valores do evento (retornos em fração) para a interface narrar em qualquer idioma. */
  data?: Record<string, number | boolean>;
  /** Narração pronta em português. */
  text: string;
}

export interface FriendlyState {
  t: number;
  score: Record<TeamSide, number>;
  ret: Record<TeamSide, number>;
  counterAttack: boolean;
  finished: boolean;
}

/** Preço atual por assetId (USD). */
export type Prices = Record<string, number>;

interface TeamLive {
  lineup: Lineup;
  bonus: number;
  ownGoals: number;
  sprinted: Set<string>;
  ownGoaled: Set<string>;
  lastSaveT: number;
}

const fmtPct = (r: number) => `${r >= 0 ? '+' : ''}${(r * 100).toFixed(2)}%`;
const minute = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}'`;

/**
 * Amistoso ao vivo. Alimente com `tick(t, preços)` a cada ~15s; cada chamada devolve os eventos
 * novos. Mesma lógica no navegador e no servidor.
 */
export class FriendlyMatch {
  readonly duration: number;
  private readonly teams: Record<TeamSide, TeamLive>;
  private readonly start: Prices;
  private readonly history: { t: number; prices: Prices }[] = [];
  private state: FriendlyState;
  /** Gols "de jogo" (sem gols contra), com histerese para o placar não oscilar. */
  private base: Record<TeamSide, number> = { A: 0, B: 0 };
  readonly events: FriendlyEvent[] = [];

  constructor(a: Lineup, b: Lineup, startPrices: Prices, opts: { turbo?: boolean } = {}) {
    this.duration = opts.turbo ? FRIENDLY.turboDurationSec : FRIENDLY.durationSec;
    const mk = (lineup: Lineup): TeamLive => ({
      lineup,
      bonus: 0,
      ownGoals: 0,
      sprinted: new Set(),
      ownGoaled: new Set(),
      lastSaveT: -Infinity,
    });
    this.teams = { A: mk(a), B: mk(b) };
    for (const id of this.assetIds()) {
      if (!(startPrices[id]! > 0)) throw new Error(`Preço inicial inválido para ${id}`);
    }
    this.start = { ...startPrices };
    this.history.push({ t: 0, prices: { ...startPrices } });
    this.state = { t: 0, score: { A: 0, B: 0 }, ret: { A: 0, B: 0 }, counterAttack: false, finished: false };
    this.events.push({ kind: 'kickoff', t: 0, text: "00' Bola rolando!" });
  }

  assetIds(): string[] {
    return [...new Set([...this.teams.A.lineup.picks, ...this.teams.B.lineup.picks].map((p) => p.assetId))];
  }

  get current(): FriendlyState {
    return { ...this.state, score: { ...this.state.score }, ret: { ...this.state.ret } };
  }

  private returnsAt(prices: Prices): Returns {
    const r: Returns = {};
    for (const id of this.assetIds()) {
      const p = prices[id] ?? this.history[this.history.length - 1]!.prices[id]!;
      r[id] = p / this.start[id]! - 1;
    }
    return r;
  }

  tick(t: number, prices: Prices): FriendlyEvent[] {
    if (this.state.finished) return [];
    t = Math.min(t, this.duration);
    const merged = { ...this.history[this.history.length - 1]!.prices, ...prices };
    this.history.push({ t, prices: merged });
    const returns = this.returnsAt(merged);
    const fresh: FriendlyEvent[] = [];

    for (const side of ['A', 'B'] as TeamSide[]) {
      const team = this.teams[side];
      const captain = team.lineup.captain;
      for (const p of team.lineup.picks) {
        // Golaço de Arrancada: atacante ou capitão ganha +0,60% em até 3 min, na direção escolhida
        // (long: sobe a partir da mínima; short: cai a partir da máxima).
        if ((p.position === 'FWD' || p.assetId === captain) && !team.sprinted.has(p.assetId)) {
          const now = merged[p.assetId]!;
          const window = this.history.filter((h) => h.t >= t - FRIENDLY.sprintWindowSec).map((h) => h.prices[p.assetId]!);
          const gain = signedReturn(p, 1) > 0 ? now / Math.min(...window) - 1 : 1 - now / Math.max(...window);
          if (gain >= FRIENDLY.sprintRise) {
            team.sprinted.add(p.assetId);
            team.bonus += FRIENDLY.sprintBonus;
            fresh.push({ kind: 'sprint', side, t, assetId: p.assetId, data: { gain, short: signedReturn(p, 1) < 0 }, text: `${minute(t)} Golaço de Arrancada! ${p.assetId} dispara em 3 minutos.` });
          }
        }
        // Gol Contra: atacante perde 1,20% no jogo, na direção escolhida.
        const signed = signedReturn(p, returns[p.assetId]!);
        if (p.position === 'FWD' && !team.ownGoaled.has(p.assetId) && signed <= FRIENDLY.ownGoalDrop) {
          team.ownGoaled.add(p.assetId);
          team.ownGoals++;
          fresh.push({ kind: 'own_goal', side, t, assetId: p.assetId, data: { ret: signed, short: signed !== returns[p.assetId] }, text: `${minute(t)} Gol contra! ${p.assetId} vai contra o técnico: ${fmtPct(signed)}.` });
        }
      }
    }

    const ret = {
      A: teamPerformance(this.teams.A.lineup, returns, 'neutral').ret + this.teams.A.bonus,
      B: teamPerformance(this.teams.B.lineup, returns, 'neutral').ret + this.teams.B.bonus,
    };

    // 🧤 Defesa Milagrosa: mercado (média simples dos ativos em campo) cai, mas GK+DEF seguram no zero.
    const all = this.assetIds().map((id) => returns[id]!);
    const market = all.reduce((s, x) => s + x, 0) / all.length;
    for (const side of ['A', 'B'] as TeamSide[]) {
      const team = this.teams[side];
      const back = team.lineup.picks.filter((p) => p.position === 'GK' || p.position === 'DEF');
      const w = back.reduce((s, p) => s + p.weight, 0);
      const backRet = back.reduce((s, p) => s + p.weight * signedReturn(p, returns[p.assetId]!), 0) / w;
      if (market < 0 && backRet >= 0 && t - team.lastSaveT >= FRIENDLY.sprintWindowSec) {
        team.lastSaveT = t;
        fresh.push({ kind: 'save', side, t, data: { market, back: backRet }, text: `${minute(t)} Defesa milagrosa! Mercado em ${fmtPct(market)}, mas a defesa segura ${fmtPct(backRet)}.` });
      }
    }

    const raw = friendlyScore(ret.A, ret.B);
    const counterAttack = raw.counterAttack;
    const prevBase = { ...this.base };
    // Histerese: gol sobe na hora, mas só é anulado (VAR) quando o retorno perde um passo inteiro.
    for (const side of ['A', 'B'] as TeamSide[]) {
      const r = raw.score[side];
      if (r > this.base[side]) this.base[side] = r;
      else if (r <= this.base[side] - 2) this.base[side] -= 1;
    }
    const score = {
      A: Math.max(0, this.base.A - this.teams.A.ownGoals),
      B: Math.max(0, this.base.B - this.teams.B.ownGoals),
    };
    // Gols e VAR seguem o placar-base; o gol contra já foi narrado no próprio evento.
    for (const side of ['A', 'B'] as TeamSide[]) {
      const diff = this.base[side] - prevBase[side];
      for (let i = 0; i < diff; i++) {
        fresh.push({
          kind: 'goal',
          side,
          t,
          data: { ret: ret[side], counter: counterAttack },
          text: `${minute(t)} GOL do time ${side}! ${counterAttack ? 'No contra-ataque, ' : ''}retorno ${fmtPct(ret[side])}.`,
        });
      }
      if (diff < 0) fresh.push({ kind: 'var', side, t, data: { ret: ret[side] }, text: `${minute(t)} VAR anula: o time ${side} devolveu o retorno (${fmtPct(ret[side])}).` });
    }

    this.state = { t, score, ret, counterAttack, finished: t >= this.duration };
    if (this.state.finished) {
      fresh.push({ kind: 'final', t, data: { a: score.A, b: score.B }, text: `${minute(t)} Fim de jogo: A ${score.A} x ${score.B} B.` });
    }
    this.events.push(...fresh);
    return fresh;
  }

  /** Prancheta do Técnico: MVP, âncora e o mesmo elenco simulado em Casa e Fora. */
  clipboard(side: TeamSide): { mvp: PickContribution; anchor: PickContribution; homeRet: number; awayRet: number } {
    const last = this.history[this.history.length - 1]!.prices;
    const returns = this.returnsAt(last);
    const lineup = this.teams[side].lineup;
    const { mvp, anchor } = mvpAndAnchor(teamPerformance(lineup, returns, 'neutral'));
    return {
      mvp,
      anchor,
      homeRet: teamPerformance(lineup, returns, 'home').ret + this.teams[side].bonus,
      awayRet: teamPerformance(lineup, returns, 'away').ret + this.teams[side].bonus,
    };
  }
}

/** Placar do amistoso: 1 gol a cada +0,15%; ambos negativos => contra-ataque (0,20% evitado = 1 gol). */
export function friendlyScore(
  a: number,
  b: number,
  ownGoalsA = 0,
  ownGoalsB = 0,
): { score: Record<TeamSide, number>; counterAttack: boolean } {
  const goals = (r: number) => Math.max(0, Math.floor(r / FRIENDLY.goalStep + 1e-9));
  let A: number;
  let B: number;
  let counterAttack = false;
  if (a < 0 && b < 0) {
    counterAttack = true;
    const g = Math.floor(Math.abs(a - b) / FRIENDLY.counterStep + 1e-9);
    [A, B] = a > b ? [g, 0] : [0, g];
  } else {
    [A, B] = [goals(a), goals(b)];
  }
  return { score: { A: Math.max(0, A - ownGoalsA), B: Math.max(0, B - ownGoalsB) }, counterAttack };
}
