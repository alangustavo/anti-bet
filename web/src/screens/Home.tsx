import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { DIVISIONS, type DivisionId } from '@engine';
import { useGame } from '../lib/store';
import { explorer, sol, worldCupBalance, WORLD_CUP } from '../lib/solana';
import { AnimatedNumber, rise, stagger } from '../components/ui';
import { fmtPct, fmtUsd } from '../lib/squad';
import { haptic } from '../lib/fx';
import { Trophy } from '../components/Trophy';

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
      <div className="eyebrow">WorldCupVault · on-chain</div>
      <div className="amount mt8">
        {lamports === null ? <span className="skeleton" style={{ display: 'inline-block', width: 180, height: 40 }} /> : <AnimatedNumber value={sol(lamports)} format={(v) => `◎ ${v.toFixed(6)}`} />}
      </div>
      <p className="muted small" style={{ margin: '6px 0 10px', maxWidth: 270 }}>
        20% do rendimento de <b style={{ color: 'var(--ice)' }}>todas as divisões</b> cai aqui. Superpote do Campeonato Mundial: 50/30/20.
      </p>
      <a className="chip gold" href={explorer('address', WORLD_CUP.toBase58())} target="_blank" rel="noreferrer">
        <span className="dot" /> Auditar no Solana Explorer ↗
      </a>
    </motion.div>
  );
}

function Ladder() {
  const rows: { id: DivisionId; extra: string }[] = [
    { id: 'A', extra: 'Cauda longa Solana' },
    { id: 'B', extra: 'Mid-caps · AI · DePIN · RWA' },
    { id: 'C', extra: 'Ações tokenizadas' },
    { id: 'D', extra: 'Top 100 CoinGecko' },
  ];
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
              <b>{d.name}</b> <span className="muted">· {r.extra}</span>
            </div>
            <div className="row small mono">
              <span className="muted">C$ {d.budget}</span>
              <span className={r.id === 'D' ? 'lime' : ''}>${d.entryUsd.toFixed(2)}</span>
              {r.id === 'D' && <span className="chip lime" style={{ padding: '2px 8px' }}>você</span>}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export default function Home() {
  const { go } = useGame();
  return (
    <motion.div variants={stagger} initial="hidden" animate="show">
      <Ticker />
      <motion.section variants={rise} className="hero">
        <div className="eyebrow">Fantasy de cripto · Zero-Loss · Solana</div>
        <h1 className="mt8">
          Aposta? <span className="stroke">Não.</span>
          <br />
          Escale, <span className="lime">analise</span> e saque 100%.
        </h1>
        <p className="muted" style={{ margin: '12px 0 0' }}>
          Seu depósito fica travado num cofre on-chain gerando rendimento. Quem ganha a liga leva o yield. Quem perde saca{' '}
          <b style={{ color: 'var(--ice)' }}>todo o principal</b> de volta.
        </p>
      </motion.section>

      <div className="stack mt16">
        <WorldCupVaultCard />

        <motion.button variants={rise} className="cta-tile" onClick={() => (haptic.tap(), go('demo'))}>
          <div className="eyebrow lime">Modo Demo · Juízes</div>
          <h2 className="mt8">38 rodadas em 15 segundos</h2>
          <p className="muted small" style={{ margin: '6px 0 0', maxWidth: 260 }}>
            Velas diárias reais da CoinGecko, turno e returno, G-3 e o split 40/22/13/20/5 executado na Solana.
          </p>
          <div className="big-ico">⚡</div>
        </motion.button>

        <motion.div variants={rise} className="grid2">
          <button className="cta-tile blue" onClick={() => (haptic.tap(), go('friendly'))}>
            <div className="eyebrow" style={{ color: 'var(--blue)' }}>Amistoso</div>
            <h3 className="mt8">Ao vivo · Turbo</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>Gols com preço real</p>
            <div className="big-ico" style={{ fontSize: 40 }}>⚽</div>
          </button>
          <button className="cta-tile" onClick={() => (haptic.tap(), go('squad'))}>
            <div className="eyebrow lime">Elenco</div>
            <h3 className="mt8">Monte seu 1-3-3-4</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>Scout educativo</p>
            <div className="big-ico" style={{ fontSize: 40 }}>📋</div>
          </button>
        </motion.div>

        <motion.div variants={rise} className="card">
          <div className="row between">
            <h3>Pirâmide de divisões</h3>
            <span className="chip">G-3 sobe · Z-4 cai</span>
          </div>
          <p className="muted small" style={{ margin: '6px 0 0' }}>Ninguém compra vaga na Série A. Todo mundo começa na D e sobe no mérito.</p>
          <Ladder />
        </motion.div>

        <motion.div variants={rise} className="card">
          <h3>Como o dinheiro se move</h3>
          <div className="split mt12">
            {[
              ['Campeão', 40, 'var(--gold)'],
              ['Vice', 22, '#e6e6e6'],
              ['3º lugar', 13, '#d08a4e'],
              ['Copa do Mundo', 20, 'var(--lime)'],
              ['Protocolo', 5, 'var(--muted)'],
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
                <span className="mono" style={{ textAlign: 'right' }}>{pct}% <span className="muted">yield</span></span>
              </div>
            ))}
          </div>
          <div className="tip mt12">
            <span>🛡️</span>
            <span>O principal nunca entra no split. Se o protocolo sumir, cada jogador saca sozinho após 7 dias de carência.</span>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
