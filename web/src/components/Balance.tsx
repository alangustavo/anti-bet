// Saldo da carteira lido direto do RPC da devnet (o Phantom atualiza o dele com atraso), com a
// variação da última mudança: depósito, pagamento ou taxa.
import { useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useI18n } from '../lib/i18n';
import { sol } from '../lib/solana';

const fmt = (lamports: number) => sol(lamports).toLocaleString('en-US', { minimumFractionDigits: 6, maximumFractionDigits: 6 });

export function WalletBalance({ refreshKey = 0 }: { refreshKey?: unknown }) {
  const { t } = useI18n();
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!publicKey) return;
    let alive = true;
    const read = () =>
      connection
        .getBalance(publicKey, 'confirmed')
        .then((b) => {
          if (!alive) return;
          if (last.current !== null && b !== last.current) setDelta(b - last.current);
          last.current = b;
          setBalance(b);
        })
        .catch(() => {});
    read();
    const id = setInterval(read, 6000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [connection, publicKey, refreshKey]);

  if (!publicKey || balance === null) return null;
  return (
    <span className="small mono wallet-balance">
      {t.sim.chainBalance(fmt(balance))}
      {delta !== null && (
        <b style={{ color: delta < 0 ? 'var(--red)' : 'var(--lime)', marginLeft: 6 }}>
          {delta > 0 ? '+' : '−'}
          {fmt(Math.abs(delta))}
        </b>
      )}
    </span>
  );
}
