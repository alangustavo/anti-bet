import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { DIVISIONS, type DivisionId } from '@engine';
import { useGame } from '../lib/store';
import { explorer, sol, worldCupBalance, WORLD_CUP } from '../lib/solana';
import { AnimatedNumber, CgCredit, rise, stagger } from '../components/ui';
import { fmtPct, fmtUsd } from '../lib/squad';
import { haptic } from '../lib/fx';
import { Trophy } from '../components/Trophy';
import { useI18n } from '../lib/i18n';
import { DepositCard, SponsoredLeagues } from '../components/Sims';
import { SignInCard } from '../components/SignIn';
import { RecoverCard } from '../components/Recover';
import { FlashLeague } from '../components/Flash';

function Ticker() {
  const { assets } = useGame();
  if (!assets.length) return <div className="ticker"><div className="skeleton" style={{ height: 16, margin: '0 16px' }} /></div>;
  const items = assets.slice(0, 30);
  const row = items.map((a) => (
    <span className="item" key={a.id}>
      <img src={a.image} alt="" />
      <b style={{ color: 'var(--ice)' }}>{a.symbol}</b>
      <span className="muted">{fmtUsd(a.usd)}</span>
      <span className={a.change24h >= 0 ? 'up' : 'down'}>{fmtPct(a.change24h)}</span>
    </span>
  ));
  return (
    <div className="ticker">
      <div className="track">
        {row}
        {row}
      </div>
    </div>
  );
}

function WorldCupVaultCard() {
  const { t } = useI18n();
  const { connection } = useConnection();
  const [lamports, setLamports] = useState<number | null>(null);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    let alive = true;
    worldCupBalance(connection).then((v) => alive && setLamports(v)).catch(() => alive && setLamports(0));
    // Atualização ao vivo: cada settle de divisão injeta 20% do yield aqui.
    const sub = connection.onAccountChange(WORLD_CUP, () => {
      worldCupBalance(connection).then((v) => {
        if (!alive) return;
        setLamports(v);
        setPulse((p) => p + 1);
        haptic.chain();
      });
    });
    return () => {
      alive = false;
      void connection.removeAccountChangeListener(sub);
    };
  }, [connection]);

  return (
    <motion.div variants={rise} className="card gold-glow vault">
      <motion.div className="trophy" key={pulse} initial={{ rotate: -12, scale: 0.8 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 10 }}>
        <Trophy size={104} />
      </motion.div>
      <div className="eyebrow">{t.home.vaultEyebrow}</div>
      <div className="amount mt8">
        {lamports === null ? <span className="skeleton" style={{ display: 'inline-block', width: 180, height: 40 }} /> : <AnimatedNumber value={sol(lamports)} format={(v) => `◎ ${v.toFixed(6)}`} />}
      </div>
      {lamports !== null && (
        <div className="small mono gold" style={{ marginTop: 4 }}>
          {t.home.vaultUsd(`US$ ${Math.round(sol(lamports) * 1000).toLocaleString('en-US')}`)}
        </div>
      )}
      <p className="muted small" style={{ margin: '6px 0 10px', maxWidth: 270 }}>
        {t.home.vaultText1} <b style={{ color: 'var(--ice)' }}>{t.home.vaultStrong}</b> {t.home.vaultText2}
      </p>
      <a className="chip gold" href={explorer('address', WORLD_CUP.toBase58())} target="_blank" rel="noreferrer">
        <span className="dot" /> {t.home.audit}
      </a>
    </motion.div>
  );
}

function Ladder() {
  const { t } = useI18n();
  const rows: { id: DivisionId; extra: string }[] = (['A', 'B', 'C', 'D'] as const).map((id) => ({ id, extra: t.home.ladder[id] }));
  return (
    <div className="ladder mt12">
      {rows.map((r, i) => {
        const d = DIVISIONS[r.id];
        return (
          <motion.div
            key={r.id}
            className={`rung ${r.id === 'D' ? 'current' : ''}`}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + i * 0.07 }}
            style={{ marginLeft: `${(3 - i) * 0}px` }}
          >
            <div>
              <b>{t.home.divisionName(r.id)}</b> <span className="muted">· {r.extra}</span>
            </div>
            <div className="row small mono">
              <span className={r.id === 'D' ? 'lime' : ''}>
                ${d.minLockedUsd.toLocaleString('en-US')} <span className="muted">{t.home.lockedLabel}</span>
              </span>
              {r.id === 'D' && <span className="chip lime" style={{ padding: '2px 8px' }}>{t.home.you}</span>}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export default function Home() {
  const { go } = useGame();
  const { t } = useI18n();
  return (
    <motion.div variants={stagger} initial="hidden" animate="show">
      <Ticker />
      <CgCredit className="" />
      <motion.section variants={rise} className="hero">
        <div className="eyebrow">{t.home.eyebrow}</div>
        <h1 className="mt8">
          {t.home.titleA} <span className="stroke">{t.home.titleNo}</span>
          <br />
          {t.home.titleB} <span className="lime">{t.home.titleAnalyze}</span> {t.home.titleC}
        </h1>
        <p className="muted" style={{ margin: '12px 0 0' }}>
          {t.home.lead} <b style={{ color: 'var(--ice)' }}>{t.home.leadStrong}</b> {t.home.leadEnd}
        </p>
      </motion.section>

      <div className="stack mt16">
        <SignInCard />
        <RecoverCard />
        <DepositCard />
        <WorldCupVaultCard />

        <motion.button variants={rise} className="cta-tile faq-tile" onClick={() => (haptic.tap(), go('faq'))}>
          <div className="eyebrow lime">{t.home.faqEyebrow}</div>
          <h3 className="mt8">{t.home.faqTitle}</h3>
          <p className="muted small" style={{ margin: '4px 0 0', maxWidth: 260 }}>{t.home.faqText}</p>
          <div className="big-ico" style={{ fontSize: 40 }}>📅</div>
        </motion.button>

        <motion.button variants={rise} className="cta-tile" onClick={() => (haptic.tap(), go('demo'))}>
          <div className="eyebrow lime">{t.home.demoEyebrow}</div>
          <h2 className="mt8">{t.home.demoTitle}</h2>
          <p className="muted small" style={{ margin: '6px 0 0', maxWidth: 260 }}>
            {t.home.demoText}
          </p>
          <div className="big-ico">⚡</div>
        </motion.button>

        <motion.div variants={rise} className="grid2">
          <button className="cta-tile blue" onClick={() => (haptic.tap(), go('friendly'))}>
            <div className="eyebrow" style={{ color: 'var(--blue)' }}>{t.home.friendlyEyebrow}</div>
            <h3 className="mt8">{t.home.friendlyTitle}</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>{t.home.friendlyText}</p>
            <div className="big-ico" style={{ fontSize: 40 }}>⚽</div>
          </button>
          <button className="cta-tile" onClick={() => (haptic.tap(), go('squad'))}>
            <div className="eyebrow lime">{t.home.squadEyebrow}</div>
            <h3 className="mt8">{t.home.squadTitle}</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>{t.home.squadText}</p>
            <div className="big-ico" style={{ fontSize: 40 }}>📋</div>
          </button>
        </motion.div>

        <motion.button variants={rise} className="cta-tile gold" onClick={() => (haptic.tap(), go('sponsor'))}>
          <div className="eyebrow" style={{ color: 'var(--gold)' }}>{t.home.sponsorEyebrow}</div>
          <h3 className="mt8">{t.home.sponsorTitle}</h3>
          <p className="muted small" style={{ margin: '4px 0 0', maxWidth: 260 }}>{t.home.sponsorText}</p>
          <div className="big-ico" style={{ fontSize: 40 }}>🤝</div>
        </motion.button>

        <motion.div variants={rise} className="card">
          <h3>{t.home.whyTitle}</h3>
          <p className="muted small" style={{ margin: '6px 0 12px' }}>{t.home.whyLead}</p>
          <div className="stack" style={{ gap: 10 }}>
            {t.home.why.map(([ico, title, text]) => (
              <div key={title} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <span style={{ fontSize: 22, lineHeight: 1.2 }}>{ico}</span>
                <span>
                  <b style={{ color: 'var(--ice)' }}>{title}</b>
                  <p className="muted small" style={{ margin: '2px 0 0' }}>{text}</p>
                </span>
              </div>
            ))}
          </div>
        </motion.div>

        <SponsoredLeagues />
        <FlashLeague />

        <motion.div variants={rise} className="card">
          <div className="row between">
            <h3>{t.home.pyramid}</h3>
            <span className="chip">{t.home.pyramidChip}</span>
          </div>
          <p className="muted small" style={{ margin: '6px 0 0' }}>{t.home.pyramidText}</p>
          <Ladder />
        </motion.div>

        <motion.div variants={rise} className="card">
          <h3>{t.home.moneyTitle}</h3>
          <div className="split mt12">
            {[
              [t.home.split.first, 40, 'var(--gold)'],
              [t.home.split.second, 22, '#e6e6e6'],
              [t.home.split.third, 13, '#d08a4e'],
              [t.home.split.worldCup, 20, 'var(--lime)'],
              [t.home.split.treasury, 5, 'var(--muted)'],
            ].map(([label, pct, color], i) => (
              <div className="bar" key={label as string}>
                <span>{label}</span>
                <div className="track">
                  <motion.div
                    className="fill"
                    style={{ background: color as string }}
                    initial={{ width: 0 }}
                    whileInView={{ width: `${((pct as number) / 40) * 100}%` }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.08, type: 'spring', stiffness: 80, damping: 16 }}
                  />
                </div>
                <span className="mono" style={{ textAlign: 'right' }}>{pct}% <span className="muted">{t.home.yieldWord}</span></span>
              </div>
            ))}
          </div>
          <div className="tip mt12">
            <span>🛡️</span>
            <span>{t.home.safety}</span>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
