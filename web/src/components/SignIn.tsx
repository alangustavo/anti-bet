// Cartão de entrada da Home: conectar carteira → assinar mensagem (grátis) → escolher papel.
import { motion } from 'motion/react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { shortAddress, useProfile, type Role } from '../lib/profile';
import { haptic } from '../lib/fx';
import { rise } from './ui';

export function SignInCard() {
  const { t } = useI18n();
  const { go } = useGame();
  const p = useProfile();

  const choose = (r: Role) => {
    haptic.goal();
    p.setRole(r);
    if (r === 'investor') go('sponsor');
  };

  if (p.signedIn && p.role) {
    return (
      <motion.div variants={rise} className="card signin-bar row" style={{ gap: 8, alignItems: 'center' }}>
        <span className="dot" />
        <span className="small">
          {t.auth.signedIn} · <b className="mono">{shortAddress(p.address!)}</b> · {p.role === 'player' ? `⚽ ${t.auth.player}` : `💼 ${t.auth.investor}`}
        </span>
        <div className="spacer" />
        <button className="chip" onClick={() => (haptic.tap(), p.setRole(null))}>{t.auth.switchRole}</button>
        <button className="chip" onClick={() => (haptic.tap(), p.signOut())}>{t.auth.signOut}</button>
      </motion.div>
    );
  }

  return (
    <motion.div variants={rise} className="card signin-card">
      <div className="eyebrow lime">{t.auth.eyebrow}</div>
      {!p.address && (
        <>
          <h3 className="mt8">{t.auth.title}</h3>
          <p className="muted small" style={{ margin: '4px 0 12px' }}>{t.auth.text}</p>
          {/* O mesmo botão do topo: conecta direto no toque (exigência das carteiras mobile). */}
          <div className="signin-connect">
            <WalletMultiButton>{t.auth.connect}</WalletMultiButton>
          </div>
        </>
      )}
      {p.address && !p.signedIn && (
        <>
          <h3 className="mt8">{t.auth.signTitle}</h3>
          <p className="muted small" style={{ margin: '4px 0 12px' }}>
            <span className="mono">{shortAddress(p.address)}</span> · {t.auth.signText}
          </p>
          {p.canSign ? (
            <>
              <button className="btn primary block signin-sign" onClick={() => (haptic.tap(), void p.signIn())}>
                {p.signing ? t.auth.signing : t.auth.sign}
              </button>
              {p.method === 'tx' && <p className="muted small mt8">{t.auth.txHint}</p>}
            </>
          ) : (
            <p className="small" style={{ color: 'var(--red, #ff6b6b)' }}>{t.auth.noSign}</p>
          )}
          {p.error && <p className="small mt8" style={{ color: 'var(--red, #ff6b6b)' }}>{p.error === 'retry' ? t.auth.retrySign : p.error}</p>}
          {p.error && p.log.length > 0 && <pre className="signin-log mono">{p.log.join('\n')}</pre>}
        </>
      )}
      {p.signedIn && !p.role && (
        <>
          <h3 className="mt8">{t.auth.roleTitle}</h3>
          <p className="muted small mono" style={{ margin: '4px 0 12px' }}>{t.auth.signedIn} · {shortAddress(p.address!)}</p>
          <div className="role-pick">
            <button className="card role" data-role="player" onClick={() => choose('player')}>
              <span style={{ fontSize: 28 }}>⚽</span>
              <b>{t.auth.player}</b>
              <span className="muted small">{t.auth.playerText}</span>
            </button>
            <button className="card role" data-role="investor" onClick={() => choose('investor')}>
              <span style={{ fontSize: 28 }}>💼</span>
              <b>{t.auth.investor}</b>
              <span className="muted small">{t.auth.investorText}</span>
            </button>
          </div>
        </>
      )}
    </motion.div>
  );
}
