// Entrada com carteira Solana (estilo "Sign-In With Solana"): a pessoa assina uma mensagem
// gratuita que prova que é dona da carteira. Nada vai para a rede; o perfil (papel escolhido)
// fica guardado por carteira neste aparelho.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { ed25519 } from '@noble/curves/ed25519.js';

export type Role = 'player' | 'investor';

interface Stored {
  role: Role | null;
  signedAt: string;
  message: string;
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
  signIn: () => Promise<void>;
  setRole: (r: Role | null) => void;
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
  const { publicKey, signMessage, disconnect } = useWallet();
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

  const signIn = useCallback(async () => {
    if (!publicKey || !signMessage) return;
    setSigning(true);
    setError(null);
    try {
      const nonce = crypto.getRandomValues(new Uint32Array(2)).join('');
      const issued = new Date().toISOString();
      const message = signInMessage(publicKey.toBase58(), nonce, issued);
      const bytes = new TextEncoder().encode(message);
      const sig = await signMessage(bytes);
      // Confere a assinatura com a chave pública antes de aceitar o login.
      if (!ed25519.verify(sig, bytes, publicKey.toBytes())) throw new Error('invalid signature');
      persist({ role: stored?.role ?? null, signedAt: issued, message, signature: b64(sig) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSigning(false);
    }
  }, [publicKey, signMessage, persist, stored]);

  const setRole = useCallback((role: Role | null) => stored && persist({ ...stored, role }), [stored, persist]);
  const signOut = useCallback(() => {
    persist(null);
    void disconnect();
  }, [persist, disconnect]);

  const value = useMemo<Profile>(
    () => ({ address, signedIn: !!address && !!stored, role: stored?.role ?? null, signing, error, canSign: !!signMessage, signIn, setRole, signOut }),
    [address, stored, signing, error, signMessage, signIn, setRole, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProfile(): Profile {
  const p = useContext(Ctx);
  if (!p) throw new Error('useProfile fora do ProfileProvider');
  return p;
}

export { short as shortAddress };
