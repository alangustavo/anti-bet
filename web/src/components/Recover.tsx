// Recupera depósitos presos em cofres que uma versão antiga da Demo fez a própria carteira bancar
// (a carteira é a autoridade do cofre). Uma assinatura: settle sem juros + payout do principal.
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useI18n } from '../lib/i18n';
import { useProfile } from '../lib/profile';
import { MWA_NAME } from '../lib/mwa';
import { haptic } from '../lib/fx';
import { explorer, findStuckVaults, recoverTx, sendViaWallet, sol, type StuckVault } from '../lib/solana';
import { rise } from './ui';

export function RecoverCard() {
  const { t } = useI18n();
  const { connection } = useConnection();
  const { publicKey, sendTransaction, wallet } = useWallet();
  const profile = useProfile();
  const [vaults, setVaults] = useState<StuckVault[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ amount: number; sig: string } | null>(null);

  const load = useCallback(() => {
    if (!publicKey || !profile.signedIn) return setVaults([]);
    findStuckVaults(connection, publicKey).then(setVaults).catch(() => setVaults([]));
  }, [connection, publicKey, profile.signedIn]);
  useEffect(load, [load]);

  if (!publicKey || (!vaults.length && !done)) return null;
  const mine = vaults.reduce((s, v) => s + v.mine, 0);
  const lost = vaults.reduce((s, v) => s + v.total - v.mine, 0);
  const fmt = (l: number) => sol(l).toFixed(2);

  const recover = async () => {
    const v = vaults[0];
    if (!v || busy) return;
    haptic.tap();
    setBusy(true);
    setErr(null);
    try {
      const sig = await sendViaWallet(connection, sendTransaction, publicKey, recoverTx(publicKey, v), [], wallet?.adapter.name === MWA_NAME);
      setDone((d) => ({ amount: (d?.amount ?? 0) + v.mine, sig }));
      setVaults((vs) => vs.slice(1));
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div variants={rise} className="card">
      <div className="eyebrow lime">{t.recover.eyebrow}</div>
      {vaults.length > 0 && (
        <>
          <h3 className="mt8">{t.recover.title}</h3>
          <p className="small muted" style={{ margin: '8px 0 4px' }}>{t.recover.text(vaults.length, fmt(mine))}</p>
          {lost > 0 && <p className="small muted" style={{ margin: '0 0 12px' }}>{t.recover.lost(fmt(lost))}</p>}
          <button className="btn primary block" disabled={busy} onClick={recover}>
            {busy ? t.recover.running : t.recover.button}
          </button>
        </>
      )}
      {err && <p className="small" style={{ color: 'var(--red)', margin: '8px 0 0' }}>{err}</p>}
      {done && (
        <p className="small mt8" style={{ margin: '8px 0 0' }}>
          ✅ {t.recover.done(fmt(done.amount))}{' '}
          <a href={explorer('tx', done.sig)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ice)' }}>
            tx ↗
          </a>
        </p>
      )}
    </motion.div>
  );
}
