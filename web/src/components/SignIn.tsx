// Cartão de entrada da Home: conectar carteira → assinar mensagem (grátis) → escolher papel →
// (jogador) dar nome ao time e montar a escalação.
import { motion } from 'motion/react';
import { useState } from 'react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { shortAddress, useProfile, type Role } from '../lib/profile';
import { haptic } from '../lib/fx';
import { saveProfile } from '../lib/league';
import { rise } from './ui';

export function SignInCard() {
  const { t } = useI18n();
  const { go, lineup } = useGame();
  const p = useProfile();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [teamErr, setTeamErr] = useState<string | null>(null);

  const saveTeam = async () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 28) return setTeamErr(t.auth.teamLength);
    if (!p.auth) return;
    setSaving(true);
    setTeamErr(null);
    try {
      await saveProfile(p.auth, name, lineup);
      p.setTeam(name);
      setEditing(false);
      haptic.goal();
    } catch (e) {
      setTeamErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const startEdit = () => {
    haptic.tap();
    setDraft(p.team ?? '');
    setTeamErr(null);
    setEditing(true);
  };

  // Jogador sem nome de time (ou trocando o nome): passo do onboarding.
  if (p.signedIn && p.role === 'player' && (!p.team || editing)) {
    return (
      <motion.div variants={rise} className="card signin-card">
        <div className="eyebrow lime">{t.auth.teamEyebrow}</div>
        <h3 className="mt8">{t.auth.teamTitle}</h3>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>{t.auth.teamText}</p>
        <form
          className="stack"
          style={{ gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            void saveTeam();
          }}
        >
          <input
            className="team-input"
            value={draft}
            maxLength={28}
            autoFocus
            placeholder={t.auth.teamPlaceholder}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="btn primary block" disabled={saving || draft.trim().length < 2}>
            {saving ? t.auth.teamSaving : t.auth.teamSave}
          </button>
          {editing && p.team && (
            <button type="button" className="chip" onClick={() => setEditing(false)}>{t.auth.teamCancel}</button>
          )}
        </form>
        {teamErr && <p className="small mt8" style={{ color: 'var(--red, #ff6b6b)' }}>{teamErr}</p>}
      </motion.div>
    );
  }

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
          {t.auth.signedIn} · <b className="mono">{shortAddress(p.address!)}</b> · {p.role === 'player' ? <>⚽ <b>{p.team ?? t.auth.player}</b></> : `💼 ${t.auth.investor}`}
        </span>
        <div className="spacer" />
        {p.role === 'player' && (
          <>
            <button className="chip" onClick={startEdit}>✏️ {t.auth.teamEdit}</button>
            <button className="chip" onClick={() => (haptic.tap(), go('squad'))}>📋 {t.auth.lineup}</button>
          </>
        )}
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
