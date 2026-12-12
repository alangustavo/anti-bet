// Entrada com carteira Solana (estilo "Sign-In With Solana"): a pessoa assina uma mensagem
// gratuita que prova que é dona da carteira. Nada vai para a rede; o perfil (papel escolhido)
// fica guardado por carteira neste aparelho.
import { AUTH_EXPIRED } from './league';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { MWA_NAME, mwaSignMessage, mwaSignTransaction } from './mwa';
import { ed25519 } from '@noble/curves/ed25519.js';

export type Role = 'player' | 'investor';
export type SignMethod = 'siws' | 'message' | 'tx';

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

interface Stored {
  role: Role | null;
  signedAt: string;
  message: string;
  signature: string;
  /** Bytes exatamente assinados (base64): o servidor da liga confere a assinatura sobre eles. */
  signed?: string;
  /** Nome do time escolhido pelo jogador. */
  team?: string;
}

/** Login da carteira enviado ao servidor da liga (league.php confere a assinatura Ed25519). */
export interface WalletAuth {
  address: string;
  signed: string;
  signature: string;
}

interface Profile {
  /** Endereço da carteira conectada (base58), mesmo sem login. */
  address: string | null;
  signedIn: boolean;
  role: Role | null;
  signing: boolean;
  error: string | null;
  /** A carteira consegue assinar mensagens? (algumas só assinam transações) */
  canSign: boolean;
  /** Registro das tentativas de login (diagnóstico no celular, sem console). */
  log: string[];
  /** Como o próximo toque vai pedir a assinatura. */
  method: SignMethod | null;
  signIn: () => Promise<void>;
  setRole: (r: Role | null) => void;
  /** Nome do time (null até o jogador escolher). */
  team: string | null;
  setTeam: (team: string) => void;
  /** Prova de login para o servidor da liga; null sem login. */
  auth: WalletAuth | null;
  signOut: () => void;
}

const key = (address: string) => `antibet:profile:${address}`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

export function signInMessage(address: string, nonce: string, issued: string): string {
  return [
    'antibet.jornadio.com wants you to sign in with your Solana account:',
    address,
    '',
    'Sign in to Anti-Bet. This only proves you own this wallet: it is free and sends no transaction.',
    '',
    'URI: https://antibet.jornadio.com',
    'Chain ID: devnet',
    `Nonce: ${nonce}`,
    `Issued At: ${issued}`,
  ].join('\n');
}

const Ctx = createContext<Profile | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { publicKey, signMessage, signTransaction, signIn: walletSignIn, disconnect, wallet } = useWallet();
  const { connection } = useConnection();
  const address = publicKey?.toBase58() ?? null;
  const [stored, setStored] = useState<Stored | null>(null);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!address) return setStored(null);
    try {
      setStored(JSON.parse(localStorage.getItem(key(address)) ?? 'null') as Stored | null);
    } catch {
      setStored(null);
    }
  }, [address]);

  const persist = useCallback(
    (s: Stored | null) => {
      if (!address) return;
      setStored(s);
      if (s) localStorage.setItem(key(address), JSON.stringify(s));
      else localStorage.removeItem(key(address));
    },
    [address],
  );

  // Formas de provar a posse da carteira, na ordem de tentativa. No Android (Mobile Wallet
  // Adapter) várias carteiras ignoram o SIWS e nem mostram o pedido de signMessage; lá a primeira
  // opção é assinar (sem enviar) uma transação de memo, o mesmo fluxo que os depósitos já usam.
  const isMwa = wallet?.adapter.name === MWA_NAME;
  const methods = useMemo<SignMethod[]>(() => {
    // Android: sessão MWA própria (lib/mwa.ts), mensagem primeiro e transação de memo como reserva.
    if (isMwa) return ['message', 'tx'];
    const m: SignMethod[] = [];
    if (walletSignIn) m.push('siws');
    if (signMessage) m.push('message');
    if (signTransaction) m.push('tx');
    return m;
  }, [isMwa, walletSignIn, signMessage, signTransaction]);
  const [attempt, setAttempt] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const note = useCallback((m: string) => setLog((l) => [...l.slice(-7), `${new Date().toISOString().slice(11, 19)} ${m}`]), []);
  useEffect(() => setAttempt(0), [address]);
  const method: SignMethod | null = methods.length ? methods[attempt % methods.length] : null;

  // Blockhash buscado antes do toque: a carteira mobile só abre se for chamada direto no gesto.
  const blockhash = useRef<string | null>(null);
  useEffect(() => {
    if (!address || !methods.includes('tx')) return;
    let live = true;
    const load = () => connection.getLatestBlockhash('confirmed').then((b) => live && (blockhash.current = b.blockhash)).catch(() => {});
    load();
    const id = setInterval(load, 30_000);
    return () => { live = false; clearInterval(id); };
  }, [address, methods, connection]);

  const signIn = useCallback(async () => {
    if (!publicKey || !method) return;
    // Tocar de novo com um pedido parado (carteira não mostrou nada) passa para a próxima forma.
    if (signing) {
      note(`${method}: sem resposta, próxima forma`);
      setAttempt((a) => a + 1);
      setSigning(false);
      setError('retry');
      return;
    }
    const nonce = crypto.getRandomValues(new Uint32Array(2)).join('');
    const issued = new Date().toISOString();
    const text = signInMessage(publicKey.toBase58(), nonce, issued);
    let pending: Promise<{ bytes: Uint8Array; sig: Uint8Array; key: Uint8Array }>;
    if (method === 'siws') {
      pending = walletSignIn!({
        domain: location.host,
        address: publicKey.toBase58(),
        statement: 'Sign in to Anti-Bet. This only proves you own this wallet: it is free and sends no transaction.',
        uri: location.origin,
        version: '1',
        // Sem chainId: o login só prova a posse da carteira. Com 'solana:devnet', a Phantom recusa o
        // pedido quando está em outra rede ("chain ID does not match the provided chain ID").
        nonce,
        issuedAt: issued,
      }).then((out) => ({ bytes: out.signedMessage, sig: out.signature, key: out.account.publicKey as Uint8Array }));
    } else if (method === 'message') {
      const bytes = new TextEncoder().encode(text);
      pending = (isMwa ? mwaSignMessage(publicKey, bytes) : signMessage!(bytes)).then((sig) => ({ bytes, sig, key: publicKey.toBytes() }));
    } else {
      if (!blockhash.current) {
        note('tx: blockhash ainda não carregou');
        setError('retry');
        return;
      }
      // VersionedTransaction: o Mobile Wallet Adapter serializa Transaction (legacy) exigindo
      // todas as assinaturas e falha antes de chegar à carteira ("Missing signature").
      const msg = new TransactionMessage({
        payerKey: publicKey,
        recentBlockhash: blockhash.current,
        instructions: [
          new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') }),
        ],
      }).compileToLegacyMessage();
      // Só assinada, nunca enviada: nenhuma taxa é cobrada.
      const unsigned = new VersionedTransaction(msg);
      pending = (isMwa ? mwaSignTransaction(publicKey, unsigned) : signTransaction!(unsigned)).then((signed) => {
        const keys = signed.message.staticAccountKeys;
        const i = keys.findIndex((k) => k.equals(publicKey));
        const sig = i >= 0 ? signed.signatures[i] : undefined;
        if (!sig || sig.every((b) => b === 0)) throw new Error('no signature returned');
        return { bytes: signed.message.serialize(), sig, key: publicKey.toBytes() };
      });
    }
    note(`${method}: pedido enviado (${wallet?.adapter.name ?? '?'})`);
    setSigning(true);
    setError(null);
    try {
      const { bytes, sig, key } = await pending;
      // Confere a assinatura com a chave pública antes de aceitar o login.
      if (!ed25519.verify(sig, bytes, key)) throw new Error('invalid signature');
      note(`${method}: assinado`);
      persist({ role: stored?.role ?? null, team: stored?.team, signedAt: issued, message: text, signature: b64(sig), signed: b64(bytes) });
      setError(null);
    } catch (e) {
      const err = e as Error & { cause?: unknown };
      const cause = err?.cause instanceof Error ? ` ← ${err.cause.message}` : '';
      note(`${method}: erro ${err?.name ?? ''} ${err?.message ?? String(e)}${cause}`);
      if (methods.length > 1) {
        setAttempt((a) => a + 1);
        setError('retry');
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSigning(false);
    }
  }, [publicKey, method, methods, signing, isMwa, walletSignIn, signMessage, signTransaction, persist, stored, note, wallet]);

  const setRole = useCallback((role: Role | null) => stored && persist({ ...stored, role }), [stored, persist]);
  const setTeam = useCallback((team: string) => stored && persist({ ...stored, team }), [stored, persist]);
  const auth = useMemo<WalletAuth | null>(
    () => (address && stored?.signed ? { address, signature: stored.signature, signed: stored.signed } : null),
    [address, stored],
  );
  // Login salvo por versão antiga (sem os bytes assinados) ou recusado pelo servidor: pede para
  // assinar de novo, mantendo nome do time e papel.
  useEffect(() => {
    const expire = () => setStored((s) => {
      if (!s?.signed || !address) return s;
      const next = { ...s, signed: undefined };
      localStorage.setItem(key(address), JSON.stringify(next));
      return next;
    });
    window.addEventListener(AUTH_EXPIRED, expire);
    return () => window.removeEventListener(AUTH_EXPIRED, expire);
  }, [address]);
  const signOut = useCallback(() => {
    persist(null);
    void disconnect();
  }, [persist, disconnect]);

  const value = useMemo<Profile>(
    () => ({ address, signedIn: !!address && !!stored?.signed, role: stored?.role ?? null, signing, error, canSign: !!method, method, log, signIn, setRole, signOut, team: stored?.team ?? null, setTeam, auth }),
    [address, stored, signing, error, method, log, signIn, setRole, signOut, setTeam, auth],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProfile(): Profile {
  const p = useContext(Ctx);
  if (!p) throw new Error('useProfile fora do ProfileProvider');
  return p;
}

export { short as shortAddress };
