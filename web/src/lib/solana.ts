import { Buffer } from 'buffer';
import { mwaSignAndSend } from './mwa';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
  type SendOptions,
  type AccountMeta,
} from '@solana/web3.js';
import idl from '../idl/antibet_vault.json';
import devnet from '../idl/devnet.json';

export const RPC = 'https://api.devnet.solana.com';
export const PROGRAM_ID = new PublicKey(devnet.programId);
export const CONFIG = new PublicKey(devnet.config);
export const WORLD_CUP = new PublicKey(devnet.worldCupVault);
export const TREASURY = new PublicKey(devnet.treasury);

export const explorer = (kind: 'tx' | 'address', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
export const sol = (lamports: number) => lamports / LAMPORTS_PER_SOL;

const disc = (name: string) => Buffer.from(idl.instructions.find((i) => i.name === name)!.discriminator);

const u64 = (v: bigint) => {
  const b = Buffer.alloc(8);
  new DataView(b.buffer, b.byteOffset, 8).setBigUint64(0, v, true);
  return b;
};
const i64 = (v: bigint) => {
  const b = Buffer.alloc(8);
  new DataView(b.buffer, b.byteOffset, 8).setBigInt64(0, v, true);
  return b;
};
const u8 = (v: number) => Buffer.from([v]);

const meta = (pubkey: PublicKey, isSigner = false, isWritable = false): AccountMeta => ({ pubkey, isSigner, isWritable });
const ix = (name: string, keys: AccountMeta[], args: Buffer[] = []) =>
  new TransactionInstruction({ programId: PROGRAM_ID, keys, data: Buffer.concat([disc(name), ...args]) });

export const divisionPda = (leagueId: bigint) =>
  PublicKey.findProgramAddressSync([Buffer.from('division'), u64(leagueId)], PROGRAM_ID)[0];
export const playerPda = (division: PublicKey, owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('player'), division.toBuffer(), owner.toBuffer()], PROGRAM_ID)[0];

export const ixCreateLeague = (authority: PublicKey, leagueId: bigint, division: number, principal: bigint, maxPlayers: number, endTs: bigint) =>
  ix(
    'create_league',
    [meta(authority, true, true), meta(divisionPda(leagueId), false, true), meta(SystemProgram.programId)],
    [u64(leagueId), u8(division), u64(principal), u8(maxPlayers), i64(endTs)],
  );

export const ixDeposit = (payer: PublicKey, division: PublicKey, owner: PublicKey) =>
  ix(
    'deposit',
    [meta(payer, true, true), meta(division, false, true), meta(playerPda(division, owner), false, true), meta(SystemProgram.programId)],
    [owner.toBuffer()],
  );

export const ixAccrueYield = (source: PublicKey, division: PublicKey, amount: bigint) =>
  ix('accrue_yield', [meta(source, true, true), meta(division, false, true), meta(SystemProgram.programId)], [u64(amount)]);

export const ixSettle = (authority: PublicKey, division: PublicKey, winners: [PublicKey, PublicKey, PublicKey]) =>
  ix('settle', [
    meta(authority, true),
    meta(division, false, true),
    meta(CONFIG),
    meta(WORLD_CUP, false, true),
    meta(TREASURY, false, true),
    ...winners.map((w) => meta(playerPda(division, w), false, true)),
  ]);

/** A plataforma paga o jogador: principal + prêmio vão ao dono registrado, sem a assinatura dele. */
export const ixPayout = (caller: PublicKey, division: PublicKey, owner: PublicKey) =>
  ix('payout', [meta(caller, true, true), meta(division, false, true), meta(owner, false, true), meta(playerPda(division, owner), false, true)]);

/** Financeira simulada (devnet): recebe o principal das ligas e devolve principal + juros. */
export const RESERVE = PublicKey.findProgramAddressSync([Buffer.from('lending_reserve')], PROGRAM_ID)[0];
export const loanPda = (division: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from('loan'), division.toBuffer()], PROGRAM_ID)[0];
/** Vagas por liga no programa (temporada oficial de 28 clubes). */
export const MAX_PLAYERS = 28;

export const ixLend = (authority: PublicKey, division: PublicKey) =>
  ix('lend', [meta(authority, true, true), meta(division, false, true), meta(RESERVE, false, true), meta(loanPda(division), false, true), meta(SystemProgram.programId)]);

export const ixRepay = (caller: PublicKey, division: PublicKey) =>
  ix('repay', [meta(caller, true), meta(division, false, true), meta(RESERVE, false, true), meta(loanPda(division), false, true)]);

export const ixWithdraw = (owner: PublicKey, division: PublicKey) =>
  ix('withdraw', [meta(owner, true, true), meta(division, false, true), meta(playerPda(division, owner), false, true)]);

/** Quem paga e assina: a carteira conectada ou a patrocinadora da demo. */
export interface Payer {
  publicKey: PublicKey;
  label: string;
  /** Bots com chave no servidor (patrocinadora). Sem isso, os bots são chaves efêmeras do navegador. */
  bots?: PublicKey[];
  send(conn: Connection, tx: Transaction, extraSigners: Keypair[]): Promise<string>;
}

const API = import.meta.env.VITE_API ?? '/api';
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/**
 * Patrocinadora da demo: a chave fica só no servidor (proxy/demo.php). O navegador monta a
 * transação e o servidor assina, se ela passar na lista fechada de instruções permitidas.
 */
export async function sponsorPayer(): Promise<Payer | null> {
  const r = await fetch(`${API}/demo.php?op=info`);
  if (!r.ok) return null;
  const info = (await r.json()) as { sponsor: string; bots: string[] };
  const publicKey = new PublicKey(b64(info.sponsor));
  return {
    publicKey,
    label: 'demo-sponsor',
    bots: info.bots.map((k) => new PublicKey(b64(k))),
    async send(conn, tx, extra) {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
      tx.recentBlockhash = blockhash;
      tx.feePayer = publicKey;
      if (extra.length) tx.partialSign(...extra);
      const message = Buffer.from(tx.serializeMessage()).toString('base64');
      const res = await fetch(`${API}/demo.php?op=sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const body = (await res.json()) as { signatures?: { pubkey: string; signature: string }[]; error?: string };
      if (!res.ok || !body.signatures) throw new Error(body.error ?? `Assinatura recusada (${res.status})`);
      for (const s of body.signatures) tx.addSignature(new PublicKey(b64(s.pubkey)), Buffer.from(b64(s.signature)));
      // serialize() confere todas as assinaturas antes de enviar.
      const sig = await conn.sendRawTransaction(tx.serialize());
      // Consulta em vez de websocket: no celular, depois de voltar da carteira, o confirmTransaction
      // levava ~35 s por transação, e o passo 3 (cerca de 12 transações) passava de um minuto.
      await pollConfirmed(conn, sig, lastValidBlockHeight);
      return sig;
    },
  };
}

export interface SettlementStep {
  key: 'deposit' | 'settle' | 'withdraw';
  label: string;
  sig?: string;
}

export interface SettlementResult {
  division: PublicKey;
  principalPerPlayer: number;
  players: number;
  yieldLamports: number;
  split: { first: number; second: number; third: number; worldCup: number; treasury: number };
  userPrize: number;
  userPrincipalBack: number;
  /** Prêmio (lamports) de cada jogador real, por carteira. */
  prizes: Record<string, number>;
  sigs: Record<SettlementStep['key'], string>;
}

const PLAYER_SPACE = 8 + 32 + 32 + 8 + 8 + 1;

/**
 * A temporada inteira na Solana, perto do real:
 * 1. a patrocinadora da demo cria o cofre e deposita o principal de cada bot; o usuário deposita o seu;
 * 2. a liga empresta todo o principal à financeira simulada (lend);
 * 3. a financeira devolve principal + juros de 7% a.a. × 2/12 (repay) e o settle divide só os
 *    juros: 40/22/13 ao pódio real da simulação, 20% ao Mundial, 5% ao protocolo;
 * 4. a plataforma paga todos (payout): 100% do principal + prêmio vão direto a cada dono, sem
 *    assinatura do jogador; os bots devolvem tudo à patrocinadora.
 * Com a carteira do usuário, ela assina só o próprio depósito e só recebe (+ prêmio − taxa do depósito).
 * Sem patrocinadora, a carteira paga tudo, com 3 bots efêmeros.
 */
export async function runSeasonSettlement(
  conn: Connection,
  payer: Payer,
  userRank: number,
  onStep: (step: SettlementStep['key'], sig: string) => void,
  opts: {
    principalSol?: number;
    clubs?: number;
    sponsor?: Payer | null;
    /** Antes da assinatura do usuário: resolve no toque dele (a carteira mobile só abre a partir de um gesto). */
    userTurn?: () => Promise<void>;
    /** Cofre já aberto pelo card de depósito, com o depósito do usuário dentro: a Demo só completa a liga. */
    existing?: { leagueId: bigint; principal: bigint };
    /** Outros jogadores reais já depositados no cofre existente (liga compartilhada). */
    members?: PublicKey[];
    /** Pódio on-chain a partir das chaves dos bots usados (liga compartilhada: o pódio pode ser de qualquer um). */
    winners?: (bots: PublicKey[]) => PublicKey[];
  } = {},
): Promise<SettlementResult> {
  const house = !payer.bots && opts.sponsor?.bots ? opts.sponsor : payer;
  const split = house !== payer;
  // Carteira de jogador nunca banca a liga: sem patrocinadora, ou sem cofre com o depósito dele, recusa.
  if (!payer.bots && (!split || !opts.existing)) throw new Error('A Demo só usa sua carteira para liquidar um depósito seu já feito no cofre.');
  const existing = split ? opts.existing : undefined;
  const principal = existing?.principal ?? BigInt(Math.round((opts.principalSol ?? 0.1) * LAMPORTS_PER_SOL));
  const leagueId = existing?.leagueId ?? newLeagueId();
  const division = divisionPda(leagueId);

  // Bots: com a patrocinadora, as chaves ficam no servidor (todos os clubes da liga depositam);
  // sem ela, 3 chaves efêmeras do navegador.
  const local = house.bots ? [] : [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  const members = existing ? (opts.members ?? []) : [];
  const botKeys = (house.bots ?? local.map((k) => k.publicKey)).slice(0, Math.max(2, (opts.clubs ?? 20) - 1 - members.length));
  let winners: PublicKey[] = [];
  if (opts.winners) winners = opts.winners(botKeys);
  else {
    let b = 0;
    for (let pos = 1; pos <= 3; pos++) winners.push(pos === userRank ? payer.publicKey : botKeys[b++]!);
  }
  const owners = [payer.publicKey, ...members, ...botKeys];
  if (split) await assertHouseFunds(conn, house, principal * BigInt(botKeys.length));
  const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

  // 1. Cofre + depósitos (os bots em lotes, para caber no limite de tamanho da transação).
  const now = BigInt(Math.floor(Date.now() / 1000));
  const create = ixCreateLeague(house.publicKey, leagueId, 0, principal, MAX_PLAYERS, now - 60n);
  const userDeposit = ixDeposit(split ? payer.publicKey : house.publicKey, division, payer.publicKey);
  const batches = chunk(botKeys, 9);
  let s1 = '';
  // Com a carteira do usuário: cofre vazio primeiro, depois a assinatura dele e só então os bots.
  // Se ele desistir na carteira, nenhum depósito dos bots fica preso num cofre sem liquidação.
  if (split && !existing) {
    await house.send(conn, new Transaction().add(create), []);
    // A carteira simula a transação pelo RPC dela: espera o cofre recém-criado ficar finalizado
    // para ela enxergá-lo (antes disso o Phantom fica carregando para sempre).
    await waitFinalized(conn, division);
    if (opts.userTurn) await opts.userTurn();
    s1 = await payer.send(conn, new Transaction().add(userDeposit), []);
  }
  for (let i = 0; i < batches.length; i++) {
    const tx = new Transaction();
    if (i === 0 && !split) tx.add(create);
    batches[i]!.forEach((o) => tx.add(ixDeposit(house.publicKey, division, o)));
    if (!split && i === batches.length - 1) tx.add(userDeposit);
    s1 = await house.send(conn, tx, []);
  }
  onStep('deposit', s1);

  // 2. Empréstimo à financeira; 3. devolução com juros + settle, na mesma transação.
  await house.send(conn, new Transaction().add(ixLend(house.publicKey, division)), []);
  const s2 = await house.send(
    conn,
    new Transaction().add(ixRepay(house.publicKey, division), ixSettle(house.publicKey, division, winners as [PublicKey, PublicKey, PublicKey])),
    [],
  );
  onStep('settle', s2);

  const [loanInfo, ...playerInfos] = await conn.getMultipleAccountsInfo([loanPda(division), ...owners.map((o) => playerPda(division, o))], 'confirmed');
  const interest = loanInfo ? Number(loanInfo.data.readBigUInt64LE(8 + 32 + 8)) : 0;
  const prizes = playerInfos.map((info) => (info ? Number(info.data.readBigUInt64LE(8 + 32 + 32 + 8)) : 0));
  const rent = await conn.getMinimumBalanceForRentExemption(PLAYER_SPACE);

  // 4. A plataforma paga todos (payout, sem assinatura do jogador); os bots devolvem tudo à patrocinadora.
  const firstBot = 1 + members.length;
  const botOut = (k: PublicKey, i: number) => {
    const back = Number(principal) + prizes[i + firstBot]! + (playerInfos[i + firstBot]?.lamports ?? rent);
    return [ixPayout(house.publicKey, division, k), SystemProgram.transfer({ fromPubkey: k, toPubkey: house.publicKey, lamports: back })];
  };
  const s3 = await house.send(conn, new Transaction().add(ixPayout(house.publicKey, division, payer.publicKey)), []);
  onStep('withdraw', s3); // o dinheiro do jogador já voltou; o resto é a arrumação dos robôs
  // Os outros jogadores reais também recebem direto na carteira (sem assinar nada).
  // Em paralelo: cada assinatura do servidor da demo leva alguns segundos, e em fila os ~6 lotes
  // dos robôs deixavam o passo 3 em "assinando" por quase 2 minutos depois de o jogador já ter recebido.
  await Promise.all(chunk(members, 5).map((part) => house.send(conn, new Transaction().add(...part.map((m) => ixPayout(house.publicKey, division, m))), [])));
  if (local.length) await house.send(conn, new Transaction().add(...botKeys.flatMap(botOut)), local);
  else await Promise.all(chunk(botKeys.map((k, i) => [k, i] as const), 5).map((part) => house.send(conn, new Transaction().add(...part.flatMap(([k, i]) => botOut(k, i))), [])));

  const y = interest;
  const first = Math.floor((y * 4000) / 10_000);
  const second = Math.floor((y * 2200) / 10_000);
  const third = Math.floor((y * 1300) / 10_000);
  const worldCup = Math.floor((y * 2000) / 10_000);
  return {
    division,
    principalPerPlayer: Number(principal),
    players: owners.length,
    yieldLamports: y,
    split: { first, second, third, worldCup, treasury: y - first - second - third - worldCup },
    userPrize: prizes[0]!,
    prizes: Object.fromEntries(owners.slice(0, firstBot).map((o, i) => [o.toBase58(), prizes[i]!])),
    userPrincipalBack: Number(principal),
    sigs: { deposit: s1, settle: s2, withdraw: s3 },
  };
}

/* ───────────── Recuperar cofres bancados pela própria carteira (bug antigo da Demo) ───────────── */

export interface StuckVault {
  division: PublicKey;
  /** Principal da carteira dentro do cofre (lamports). */
  mine: number;
  /** Principal total (inclui bots efêmeros, cujas chaves se perderam). */
  total: number;
  /** Outros jogadores do cofre, para fechar o pódio do settle. */
  others: PublicKey[];
}

/** Cofres ainda não liquidados em que a carteira é a autoridade e tem depósito próprio. */
export async function findStuckVaults(conn: Connection, owner: PublicKey): Promise<StuckVault[]> {
  const vaults = await conn.getProgramAccounts(PROGRAM_ID, { filters: [{ dataSize: 214 }, { memcmp: { offset: 16, bytes: owner.toBase58() } }] });
  const out: StuckVault[] = [];
  for (const v of vaults) {
    const d = v.account.data;
    if (d[83] === 1 || d[58] === 0) continue;
    const players = await conn.getProgramAccounts(PROGRAM_ID, { filters: [{ dataSize: PLAYER_SPACE }, { memcmp: { offset: 8, bytes: v.pubkey.toBase58() } }] });
    const me = players.find((p) => new PublicKey(p.account.data.subarray(40, 72)).equals(owner));
    if (!me) continue;
    out.push({
      division: v.pubkey,
      mine: Number(me.account.data.readBigUInt64LE(72)),
      total: Number(d.readBigUInt64LE(59)),
      others: players.filter((p) => p !== me).map((p) => new PublicKey(p.account.data.subarray(40, 72))),
    });
  }
  return out;
}

/** Uma assinatura: liquida o cofre (sem juros, a carteira é a autoridade) e paga o principal dela de volta. */
export function recoverTx(owner: PublicKey, v: StuckVault): Transaction {
  return new Transaction().add(ixSettle(owner, v.division, [owner, v.others[0]!, v.others[1]!]), ixPayout(owner, v.division, owner));
}

/** Saldo distribuível do WorldCupVault (lamports acima do rent). */
export async function worldCupBalance(conn: Connection): Promise<number> {
  const info = await conn.getAccountInfo(WORLD_CUP, 'confirmed');
  if (!info) return 0;
  const rent = await conn.getMinimumBalanceForRentExemption(info.data.length);
  return info.lamports - rent;
}

/* ───────────── Envio pela carteira (desktop e mobile) ───────────── */

type WalletSend = (tx: VersionedTransaction, conn: Connection, opts?: SendOptions) => Promise<string>;

/**
 * Envia pela carteira conectada. Vai como VersionedTransaction (mensagem legacy) já assinada pelos
 * signatários extras: o Mobile Wallet Adapter serializa a Transaction legacy exigindo todas as
 * assinaturas ("Missing signature for public key") e ignora `signers`, então pré-assinamos aqui.
 */
export async function sendViaWallet(conn: Connection, send: WalletSend, feePayer: PublicKey, tx: Transaction, extra: Keypair[] = [], viaMwa = false): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = feePayer;
  const vtx = new VersionedTransaction(tx.compileMessage());
  if (extra.length) vtx.sign(extra);
  // Android: sessão MWA própria (o Phantom recusa a reautorização do adaptador padrão).
  const sig = viaMwa ? await mwaSignAndSend(feePayer, vtx, conn) : await send(vtx, conn, { preflightCommitment: 'confirmed' });
  await pollConfirmed(conn, sig, lastValidBlockHeight);
  return sig;
}

/**
 * Confirmação por consulta, sem websocket: ao voltar da carteira no celular o Chrome derruba a
 * assinatura de eventos do RPC, e o confirmTransaction demorava ~35 s para perceber a confirmação.
 */
async function pollConfirmed(conn: Connection, sig: string, lastValidBlockHeight: number): Promise<void> {
  for (let i = 0; ; i++) {
    const { value } = await conn.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) throw new Error(`transaction failed: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) return;
    if (i % 5 === 4 && (await conn.getBlockHeight('confirmed')) > lastValidBlockHeight) throw new Error('transaction expired before confirmation');
    await new Promise((r) => setTimeout(r, 800));
  }
}

/* ───────────── Temporada 1: cofres de entrada (Série D), um por faixa de depósito ───────────── */

/**
 * Criados pela autoridade do projeto no devnet (create_league, division = 0, 20 vagas,
 * Temporada 1 de 2027: trava 10/01, liquidação 09/03/2027, depois do mata-mata final; o end_ts on-chain de 05/03 só marca a data mínima do settle). Escala da demo: US$ 1 = 0,001 SOL de devnet.
 */
export const ENTRY_TIERS = [
  { usd: 10, leagueId: 2027010010n, lamports: 10_000_000 },
  { usd: 50, leagueId: 2027010050n, lamports: 50_000_000 },
  { usd: 200, leagueId: 2027010200n, lamports: 200_000_000 },
  { usd: 1000, leagueId: 2027011000n, lamports: 1_000_000_000 },
] as const;
export const ENTRY_END = new Date(Date.UTC(2027, 2, 9));

export interface EntryVaultState {
  usd: number;
  division: PublicKey;
  players: number;
  maxPlayers: number;
  settled: boolean;
}

/** Lê os 4 cofres de entrada numa só chamada. Layout: DivisionVault em state.rs. */
export async function entryVaults(conn: Connection): Promise<EntryVaultState[]> {
  const pdas = ENTRY_TIERS.map((t) => divisionPda(t.leagueId));
  const infos = await conn.getMultipleAccountsInfo(pdas, 'confirmed');
  return ENTRY_TIERS.map((t, i) => {
    const d = infos[i]?.data;
    // 8 disc + 8 league_id + 32 authority + 1 division + 8 principal = 57 → max_players, player_count;
    // + 8 total_principal + 8 yield_accrued + 8 end_ts = 83 → settled
    return {
      usd: t.usd,
      division: pdas[i]!,
      maxPlayers: d ? d[57]! : 0,
      players: d ? d[58]! : 0,
      settled: d ? d[83] === 1 : false,
    };
  });
}

export interface EntryDeposit {
  usd: number;
  division: PublicKey;
  player: PublicKey;
  lamports: number;
}

/** Depósito desta carteira em algum cofre de entrada (conta Player on-chain), se houver. */
/* ───────────── Cofre da demo: o depósito fica travado até a pessoa rodar a Demo ───────────── */

/** Faixas do depósito real (US$ 1 = 0,001 SOL). Os 27 bots depositam o mesmo valor; US$ 1.000 passaria do saldo da patrocinadora. */
export const DEMO_TIERS = [10, 50, 200] as const;
export const usdLamports = (usd: number) => usd * 1_000_000;

export function newLeagueId(): bigint {
  return BigInt.asUintN(64, BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)));
}

/** A patrocinadora tem saldo para os depósitos dos bots (+ taxas e aluguel)? Falha antes de pedir a assinatura do usuário. */
export async function assertHouseFunds(conn: Connection, house: Payer, botDeposits: bigint): Promise<void> {
  const need = botDeposits + 100_000_000n;
  const have = BigInt(await conn.getBalance(house.publicKey, 'confirmed'));
  if (have < need) throw new Error(`A patrocinadora da demo está sem saldo para os bots (tem ${sol(Number(have)).toFixed(3)} SOL, precisa de ${sol(Number(need)).toFixed(3)}). Tente um valor menor ou mais tarde.`);
}

/** Espera a conta ficar finalizada: a carteira simula pelo RPC dela e não enxerga contas recém-criadas. */
export async function waitFinalized(conn: Connection, account: PublicKey): Promise<void> {
  for (let i = 0; i < 30 && !(await conn.getAccountInfo(account, 'finalized')); i++) await new Promise((r) => setTimeout(r, 1500));
}

export interface DemoVault {
  leagueId: string;
  usd: number;
}
const demoVaultKey = (owner: PublicKey) => `antibet:demo-vault:${owner.toBase58()}`;

export function loadDemoVault(owner: PublicKey): DemoVault | null {
  try {
    return JSON.parse(localStorage.getItem(demoVaultKey(owner)) ?? 'null') as DemoVault | null;
  } catch {
    return null;
  }
}

export function saveDemoVault(owner: PublicKey, v: DemoVault | null): void {
  if (v) localStorage.setItem(demoVaultKey(owner), JSON.stringify(v));
  else localStorage.removeItem(demoVaultKey(owner));
}

/** O depósito ainda está no cofre? (o payout da Demo fecha a conta do jogador) */
export async function demoVaultLocked(conn: Connection, owner: PublicKey, v: DemoVault): Promise<boolean> {
  return !!(await conn.getAccountInfo(playerPda(divisionPda(BigInt(v.leagueId)), owner), 'confirmed'));
}

/** A patrocinadora abre um cofre novo com o principal da faixa escolhida e espera ele finalizar. */
export async function openDemoVault(conn: Connection, house: Payer, usd: number): Promise<bigint> {
  await assertHouseFunds(conn, house, BigInt(usdLamports(usd)) * BigInt(house.bots?.length ?? 27));
  const leagueId = newLeagueId();
  const now = BigInt(Math.floor(Date.now() / 1000));
  await house.send(conn, new Transaction().add(ixCreateLeague(house.publicKey, leagueId, 0, BigInt(usdLamports(usd)), MAX_PLAYERS, now - 60n)), []);
  await waitFinalized(conn, divisionPda(leagueId));
  return leagueId;
}

/** Depósito do usuário no cofre da demo: a carteira dele paga e fica como dona do principal. */
export function demoDepositTx(owner: PublicKey, leagueId: bigint): Transaction {
  return new Transaction().add(ixDeposit(owner, divisionPda(leagueId), owner));
}

/** Depósitos da carteira nos cofres de entrada, um por faixa, do maior para o menor. */
export async function myEntryDeposits(conn: Connection, owner: PublicKey): Promise<EntryDeposit[]> {
  const divs = ENTRY_TIERS.map((t) => divisionPda(t.leagueId));
  const players = divs.map((d) => playerPda(d, owner));
  const infos = await conn.getMultipleAccountsInfo(players, 'confirmed');
  const out: EntryDeposit[] = [];
  for (let i = infos.length - 1; i >= 0; i--) {
    const info = infos[i];
    if (!info) continue;
    // 8 disc + 32 league + 32 owner → principal (u64 LE)
    const lamports = Number(info.data.readBigUInt64LE(72));
    out.push({ usd: ENTRY_TIERS[i]!.usd, division: divs[i]!, player: players[i]!, lamports });
  }
  return out;
}

/** Transação do depósito: a própria carteira paga e fica como dona do principal. */
export function entryDepositTx(owner: PublicKey, usd: number): Transaction {
  const tier = ENTRY_TIERS.find((t) => t.usd === usd);
  if (!tier) throw new Error(`no entry vault for $${usd}`);
  return new Transaction().add(ixDeposit(owner, divisionPda(tier.leagueId), owner));
}
