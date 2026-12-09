import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { DIVISIONS, validateLineup, WEIGHT_MAX, WEIGHT_MIN, type Pick, type Position } from '@engine';
import { useGame } from '../lib/store';
import type { Asset } from '../lib/market';
import { fmtPct, fmtUsd, lineupCost, setWeight, swapAsset } from '../lib/squad';
import { Sheet, Sparkline, AnimatedNumber } from '../components/ui';
import { haptic, ping } from '../lib/fx';

const SLOTS: Record<Position, { y: number; xs: number[] }> = {
  FWD: { y: 16, xs: [13, 37.7, 62.3, 87] },
  MID: { y: 41, xs: [20, 50, 80] },
  DEF: { y: 65, xs: [20, 50, 80] },
  GK: { y: 87, xs: [50] },
};
const POS_LABEL: Record<Position, string> = { GK: 'Goleiro', DEF: 'Defensor', MID: 'Meio-campo', FWD: 'Atacante' };
const POS_HINT: Record<Position, string> = {
  GK: 'Escudo: ouro tokenizado ou BTC',
  DEF: 'Os mais estáveis do Top 100',
  MID: 'Volatilidade média: armam o jogo',
  FWD: 'Os mais explosivos: decidem e arriscam',
};

function ScoutBody({ asset, footer }: { asset: Asset; footer?: React.ReactNode }) {
  const s = asset.scout;
  const riskClass = asset.risk.split(' ')[0];
  return (
    <div>
      <div className="asset-head">
        <img src={asset.image} alt="" />
        <div style={{ flex: 1 }}>
          <div className="row" style={{ gap: 8 }}>
            <h2>{asset.symbol}</h2>
            <span className={`risk ${riskClass}`}>{asset.risk}</span>
          </div>
          <div className="muted small">{asset.name} · {POS_LABEL[asset.position]}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="eyebrow">Passe</div>
          <div className="mono lime" style={{ fontSize: 24, fontWeight: 800 }}>C$ {asset.price}</div>
        </div>
      </div>

      <div className="mt12">
        <div className="row between small">
          <span className="eyebrow">7 dias · OHLCV horário</span>
          <span className={asset.change24h >= 0 ? 'up mono' : 'down mono'}>{fmtPct(asset.change24h)} 24h</span>
        </div>
        <Sparkline data={asset.sparkline} />
      </div>

      <div className="grid2 mt8">
        <div className="stat">
          <div className="eyebrow">Volume / Liquidez</div>
          <div className="v">{s.volumeLiquidity.toFixed(3)}×</div>
        </div>
        <div className="stat">
          <div className="eyebrow">Oscilação diária</div>
          <div className="v">±{(asset.volatility * 100).toFixed(1)}%</div>
        </div>
      </div>
      <p className="small muted" style={{ margin: '10px 2px' }}>{s.volumeLiquidityText}</p>
      <div className="tip">
        <span>💡</span>
        <span>{s.tip}</span>
      </div>
      <p className="small muted" style={{ margin: '10px 2px 0' }}>
        Preço unitário: {fmtUsd(asset.usd)} — e ele <b>não</b> entra no passe. O que conta é tamanho, fase e risco (sem <i>unit bias</i>).
      </p>
      {footer}
    </div>
  );
}

export default function Squad() {
  const { assets, byId, lineup, setLineup, reroll, loading, error, notify } = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const [market, setMarket] = useState<Position | null>(null);
  const [candidate, setCandidate] = useState<Asset | null>(null);

  const div = DIVISIONS.D;
  const prices = useMemo(() => Object.fromEntries(assets.map((a) => [a.id, a.price])), [assets]);
  const cost = lineup ? lineupCost(lineup, byId) : 0;
  const errors = lineup ? validateLineup(lineup, 'D', prices) : [];

  if (error) return <div className="card mt16">Não consegui carregar o mercado: {error}</div>;
  if (loading || !lineup) return <SquadSkeleton />;

  const pick = selected ? lineup.picks.find((p) => p.assetId === selected) : undefined;
  const selAsset = pick ? byId.get(pick.assetId) : undefined;

  const byPos = (pos: Position) => lineup.picks.filter((p) => p.position === pos);

  const hire = (a: Asset) => {
    if (!selected) return;
    const next = swapAsset(lineup, selected, a);
    setLineup(next);
    haptic.goal();
    ping(1040);
    notify(`✍️ ${a.symbol} contratado!`);
    setCandidate(null);
    setMarket(null);
    setSelected(a.id);
  };

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow">Série D · Formação 1-3-3-4</div>
          <h2 className="mt8">Anti-Bet FC</h2>
        </div>
        <button className="btn ghost sm" onClick={() => (haptic.tap(), reroll())}>🎲 Auto-escalar</button>
      </div>

      <div className="card mt12" style={{ padding: 12 }}>
        <div className="row between small">
          <span className="muted">Orçamento</span>
          <span className="mono">
            <AnimatedNumber value={cost} format={(v) => `C$ ${v.toFixed(1)}`} /> <span className="muted">/ {div.budget}</span>
          </span>
        </div>
        <div className={`budget mt8 ${cost > div.budget ? 'over' : ''}`}>
          <motion.div animate={{ width: `${Math.min(100, (cost / div.budget) * 100)}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
        </div>
        <div className="row between small mt8">
          <span className="muted">Teto por ativo: C$ {div.maxPrice}</span>
          {errors.length === 0 ? <span className="lime">✓ Escalação válida</span> : <span className="down">{errors[0]}</span>}
        </div>
      </div>

      <div className="pitch mt12">
        <div className="lines" />
        <div className="box top" />
        <div className="box bottom" />
        {(Object.keys(SLOTS) as Position[]).map((pos) =>
          byPos(pos).map((p, i) => {
            const a = byId.get(p.assetId);
            const slot = SLOTS[pos];
            return (
              <motion.button
                key={`${pos}-${i}`}
                className={`player ${lineup.captain === p.assetId ? 'captain' : ''}`}
                style={{ left: `${slot.xs[i]}%`, top: `${slot.y}%` }}
                initial={{ opacity: 0, scale: 0.3, y: 30 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ delay: 0.05 * (i + Object.keys(SLOTS).indexOf(pos) * 3), type: 'spring', stiffness: 300, damping: 18 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => (haptic.tap(), setSelected(p.assetId))}
              >
                <AnimatePresence mode="popLayout">
                  <motion.div
                    key={p.assetId}
                    className="avatar"
                    initial={{ rotateY: 90, opacity: 0 }}
                    animate={{ rotateY: 0, opacity: 1 }}
                    exit={{ rotateY: -90, opacity: 0 }}
                    transition={{ duration: 0.35 }}
                  >
                    {a && <img src={a.image} alt="" />}
                    {lineup.captain === p.assetId && <div className="badge-c">C</div>}
                  </motion.div>
                </AnimatePresence>
                <div className="name">{a?.symbol ?? p.assetId}</div>
                <div className="meta">
                  {(p.weight * 100).toFixed(0)}% · C${a?.price}
                </div>
              </motion.button>
            );
          }),
        )}
      </div>

      <div className="card mt12">
        <div className="row" style={{ gap: 12 }}>
          <span style={{ fontSize: 26 }}>🏟️</span>
          <div className="small">
            <b style={{ color: 'var(--ice)' }}>Em casa</b> o capitão vale <b className="gold">2,5×</b> e os 4 atacantes no verde rendem <b className="lime">+1 Gol de Pressão</b>.{' '}
            <b style={{ color: 'var(--ice)' }}>Fora</b>, goleiro e defesa cortam perdas pela metade.
          </div>
        </div>
      </div>

      {/* Ficha do jogador escalado */}
      <Sheet open={!!selAsset && !market} onClose={() => setSelected(null)}>
        {selAsset && pick && (
          <ScoutBody
            asset={selAsset}
            footer={
              <PickControls
                pick={pick}
                captain={lineup.captain === pick.assetId}
                onWeight={(w) => setLineup(setWeight(lineup, pick.assetId, w))}
                onCaptain={() => {
                  setLineup({ ...lineup, captain: pick.assetId });
                  haptic.goal();
                  notify(`⭐ ${selAsset.symbol} é o novo capitão`);
                }}
                onMarket={() => setMarket(pick.position)}
              />
            }
          />
        )}
      </Sheet>

      {/* Mercado da Bola */}
      <Sheet open={!!market && !candidate} onClose={() => setMarket(null)}>
        {market && (
          <MarketList
            position={market}
            assets={assets}
            current={lineup.picks.map((p) => p.assetId)}
            outPrice={selAsset?.price ?? 0}
            cost={cost}
            onPick={(a) => (haptic.tap(), setCandidate(a))}
          />
        )}
      </Sheet>

      <Sheet open={!!candidate} onClose={() => setCandidate(null)}>
        {candidate && (
          <ScoutBody
            asset={candidate}
            footer={
              <div className="row mt16">
                <button className="btn ghost" onClick={() => setCandidate(null)}>Voltar</button>
                <button className="btn primary block" onClick={() => hire(candidate)}>Contratar por C$ {candidate.price}</button>
              </div>
            }
          />
        )}
      </Sheet>
    </div>
  );
}

function PickControls({
  pick,
  captain,
  onWeight,
  onCaptain,
  onMarket,
}: {
  pick: Pick;
  captain: boolean;
  onWeight: (w: number) => void;
  onCaptain: () => void;
  onMarket: () => void;
}) {
  return (
    <div className="mt16">
      <div className="row between">
        <span className="eyebrow">Peso no time</span>
        <span className="mono lime" style={{ fontWeight: 800 }}>{(pick.weight * 100).toFixed(1)}%</span>
      </div>
      <input
        type="range"
        min={WEIGHT_MIN * 100}
        max={WEIGHT_MAX * 100}
        step={0.5}
        value={pick.weight * 100}
        onChange={(e) => onWeight(Number(e.target.value) / 100)}
      />
      <p className="small muted" style={{ margin: '0 0 12px' }}>Os outros 10 se ajustam sozinhos para o time somar 100%.</p>
      <div className="row">
        <button className={`btn ${captain ? 'gold' : 'ghost'}`} style={{ flex: 1 }} onClick={onCaptain} disabled={captain}>
          {captain ? '⭐ Capitão' : '⭐ Tornar capitão'}
        </button>
        <button className="btn primary" style={{ flex: 1 }} onClick={onMarket}>🔁 Trocar</button>
      </div>
    </div>
  );
}

function MarketList({
  position,
  assets,
  current,
  outPrice,
  cost,
  onPick,
}: {
  position: Position;
  assets: Asset[];
  current: string[];
  outPrice: number;
  cost: number;
  onPick: (a: Asset) => void;
}) {
  const [sort, setSort] = useState<'price' | 'change' | 'risk'>('price');
  const div = DIVISIONS.D;
  const list = assets
    .filter((a) => a.position === position && !current.includes(a.id))
    .sort((a, b) => (sort === 'price' ? a.price - b.price : sort === 'change' ? b.change24h - a.change24h : a.volatility - b.volatility));
  return (
    <div>
      <div className="eyebrow">Mercado da Bola · {POS_LABEL[position]}</div>
      <h2 className="mt8">{POS_HINT[position]}</h2>
      <div className="tabs mt12">
        <button className={sort === 'price' ? 'on' : ''} onClick={() => setSort('price')}>Barganhas</button>
        <button className={sort === 'change' ? 'on' : ''} onClick={() => setSort('change')}>Em alta</button>
        <button className={sort === 'risk' ? 'on' : ''} onClick={() => setSort('risk')}>Menor risco</button>
      </div>
      <motion.div className="market-list mt12" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.02 } } }}>
        {list.map((a) => {
          const overCap = div.maxPrice !== null && a.price > div.maxPrice;
          const overBudget = cost - outPrice + a.price > div.budget;
          const blocked = overCap || overBudget;
          return (
            <motion.button
              key={a.id}
              className={`market-item ${blocked ? 'blocked' : ''}`}
              variants={{ hidden: { opacity: 0, x: 20 }, show: { opacity: 1, x: 0 } }}
              onClick={() => !blocked && onPick(a)}
              disabled={blocked}
            >
              <img src={a.image} alt="" />
              <div>
                <b style={{ color: 'var(--ice)' }}>{a.symbol}</b> <span className="muted small">{a.name}</span>
                <div className="small muted">
                  {a.risk} · <span className={a.change24h >= 0 ? 'up' : 'down'}>{fmtPct(a.change24h)}</span>
                </div>
              </div>
              <span className="small down">{overCap ? `teto C$${div.maxPrice}` : overBudget ? 'sem verba' : ''}</span>
              <span className="price">C$ {a.price}</span>
            </motion.button>
          );
        })}
      </motion.div>
    </div>
  );
}

function SquadSkeleton() {
  return (
    <div className="stack mt16">
      <div className="skeleton" style={{ height: 60 }} />
      <div className="skeleton" style={{ height: 80 }} />
      <div className="skeleton" style={{ aspectRatio: '3/4' }} />
    </div>
  );
}
