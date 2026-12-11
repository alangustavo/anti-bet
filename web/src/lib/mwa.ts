// Mobile Wallet Adapter (Android) sem reautorização.
//
// O adaptador padrão faz `reauthorize` com o token da conexão antes de cada assinatura, e o
// Phantom recusa esse passo para sites que ele não verificou ("dApp identity is not verified"),
// revogando a autorização: a carteira abre e nenhum pedido aparece. Aqui cada assinatura abre uma
// sessão nova com `authorize` (que o Phantom aceita) e assina dentro dela, numa única ida à carteira.
import { transact, type Web3MobileWallet } from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import { PublicKey, type Connection, type VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';

export const MWA_NAME = 'Mobile Wallet Adapter';

const identity = () => ({ name: 'Anti-Bet', uri: location.origin });

/** Abre a carteira, autoriza a conta esperada e roda `fn` na mesma sessão. Chamar direto no toque. */
export function mwaSession<T>(expected: PublicKey, fn: (wallet: Web3MobileWallet, addressB64: string) => Promise<T>): Promise<T> {
  // transact tipa o retorno como Promise<Promise<T>>, mas a promessa interna é desembrulhada.
  return transact<Promise<T>>(async (wallet) => {
    const auth = await wallet.authorize({ identity: identity(), chain: 'solana:devnet' });
    const account = auth.accounts.find((a) => new PublicKey(Buffer.from(a.address, 'base64')).equals(expected));
    if (!account) throw new Error(`a carteira autorizou outra conta; troque para ${expected.toBase58().slice(0, 4)}…`);
    return fn(wallet, account.address);
  }) as unknown as Promise<T>;
}

/** Assina uma mensagem; devolve a assinatura de 64 bytes. */
export async function mwaSignMessage(expected: PublicKey, message: Uint8Array): Promise<Uint8Array> {
  const [signed] = await mwaSession(expected, (w, address) => w.signMessages({ addresses: [address], payloads: [message] }));
  return signed.slice(-64);
}

/** Assina sem enviar. */
export function mwaSignTransaction(expected: PublicKey, tx: VersionedTransaction): Promise<VersionedTransaction> {
  return mwaSession(expected, (w) => w.signTransactions({ transactions: [tx] })).then(([signed]) => signed);
}

/**
 * Assina pela carteira e envia pelo RPC do site (devnet). Não usa signAndSendTransactions: nele
 * quem envia é a carteira, pela rede em que ela estiver (o Phantom em mainnet nunca conclui).
 */
export async function mwaSignAndSend(expected: PublicKey, tx: VersionedTransaction, conn: Connection): Promise<string> {
  const signed = await mwaSignTransaction(expected, tx);
  return conn.sendRawTransaction(signed.serialize(), { preflightCommitment: 'confirmed' });
}
