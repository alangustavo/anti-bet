import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { DIVISIONS, sideOf, validateLineup, WEIGHT_MAX, WEIGHT_MIN, type Pick, type Position } from '@engine';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import type { Asset } from '../lib/market';
import { fmtPct, fmtUsd, lineupCost, setWeight, sideCount, swapAsset, toggleSide } from '../lib/squad';
import { Sheet, Sparkline, AnimatedNumber } from '../components/ui';
import { haptic, ping } from '../lib/fx';

const SLOTS: Record<Position, { y: number; xs: number[] }> = {
  FWD: { y: 16, xs: [13, 37.7, 62.3, 87] },
  MID: { y: 41, xs: [20, 50, 80] },
  DEF: { y: 65, xs: [20, 50, 80] },
  GK: { y: 87, xs: [50] },
};

const fmtCompact = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(0)}M` : `$${(v / 1e3).toFixed(0)}K`);

export function ScoutBody({ asset, footer, short }: { asset: Asset; footer?: ReactNode; short?: boolean }) {
  const { t } = useI18n();
  const s = asset.scout;
  const riskClass = asset.risk.split(' ')[0];
  return (
    <div>
      <div className="asset-head">
        <img src={asset.image} alt="" />
        <div style={{ flex: 1 }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <h2>{asset.symbol}</h2>
            <span className={`risk ${riskClass}`}>{t.risk[asset.risk]}</span>
            {short && <span className="side-tag short">▼ {t.common.short}</span>}
          </div>
          <div className="muted small">
            {asset.name} · {t.positions[asset.position]}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="eyebrow">{t.squad.passe}</div>
          <div className="mono lime" style={{ fontSize: 24, fontWeight: 800 }}>C$ {asset.price}</div>
        </div>
      </div>

      <div className="mt12">
        <div className="row between small">
          <span className="eyebrow">{t.squad.spark}</span>
          <span className={asset.change24h >= 0 ? 'up mono' : 'down mono'}>
            {fmtPct(asset.change24h)} {t.squad.h24}
          </span>
        </div>
        <Sparkline data={asset.sparkline} />
      </div>

      <div className="grid3 mt8">
        <div className="stat">
          <div className="eyebrow">{t.squad.vl}</div>
          <div className="v">{s.volumeLiquidity.toFixed(3)}×</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.squad.dailyVol}</div>
          <div className="v">±{(asset.volatility * 100).toFixed(1)}%</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.squad.liquidity}</div>
          <div className="v">{fmtCompact(asset.mcap)}</div>
        </div>
      </div>
      <p className="small muted" style={{ margin: '10px 2px' }}>{t.vl[s.vlLevel]}</p>
      <div className="tip">
        <span>💡</span>
        <span>{t.tips[s.tipKey]}</span>
      </div>
      <p className="small muted" style={{ margin: '10px 2px 0' }}>
        {t.squad.unitBias1} {fmtUsd(asset.usd)} {t.squad.unitBias2} <b>{t.squad.unitBiasNot}</b> {t.squad.unitBias3} <i>unit bias</i>).
      </p>
      {footer}
    </div>
  );
}

export default function Squad() {
  const { assets, byId, lineup, setLineup, reroll, loading, error, notify } = useGame();
  const { t } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const [market, setMarket] = useState<Position | null>(null);
  const [candidate, setCandidate] = useState<Asset | null>(null);

  const div = DIVISIONS.D;
  const prices = useMemo(() => Object.fromEntries(assets.map((a) => [a.id, a.price])), [assets]);
  const cost = lineup ? lineupCost(lineup, byId) : 0;
  const errors = lineup ? validateLineup(lineup, 'D', prices) : [];

  if (error) return <div className="card mt16">{t.common.loadError(error)}</div>;
  if (loading || !lineup) return <SquadSkeleton />;

  const pick = selected ? lineup.picks.find((p) => p.assetId === selected) : undefined;
  const selAsset = pick ? byId.get(pick.assetId) : undefined;
  const counts = sideCount(lineup);
  const byPos = (pos: Position) => lineup.picks.filter((p) => p.position === pos);
  const firstError = errors[0];

  const hire = (a: Asset) => {
    if (!selected) return;
    setLineup(swapAsset(lineup, selected, a));
    haptic.goal();
    ping(1040);
    notify(t.squad.hired(a.symbol));
    setCandidate(null);
    setMarket(null);
    setSelected(a.id);
  };

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow">{t.squad.eyebrow}</div>
          <h2 className="mt8">Anti-Bet FC</h2>
        </div>
        <button className="btn ghost sm" onClick={() => (haptic.tap(), reroll())}>{t.squad.auto}</button>
      </div>

      <div className="card mt12" style={{ padding: 12 }}>
        <div className="row between small">
          <span className="muted">{t.squad.budget}</span>
          <span className="mono">
            <AnimatedNumber value={cost} format={(v) => `C$ ${v.toFixed(1)}`} /> <span className="muted">/ {div.budget}</span>
          </span>
        </div>
        <div className={`budget mt8 ${cost > div.budget ? 'over' : ''}`}>
          <motion.div animate={{ width: `${Math.min(100, (cost / div.budget) * 100)}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
        </div>
        <div className="row between small mt8">
          <span className="muted">{t.squad.cap(div.maxPrice ?? 0)}</span>
          {firstError ? (
            <span className="down">{t.lineupErrors[firstError.code](firstError)}</span>
          ) : (
            <span className="lime">{t.squad.valid}</span>
          )}
        </div>
        <div className="ls-bar mt8">
          <motion.div className="l" animate={{ flex: counts.long }} />
          <motion.div className="s" animate={{ flex: counts.short || 0.0001 }} />
        </div>
        <div className="row between small mt8">
          <span className="up">▲ {t.squad.lsCount(counts.long, counts.short)}</span>
          <span className="muted">{t.squad.lsTitle}</span>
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
            const short = sideOf(p) === 'short';
            return (
              <motion.button
                key={`${pos}-${i}`}
                className={`player ${lineup.captain === p.assetId ? 'captain' : ''} ${short ? 'is-short' : ''}`}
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
                <AnimatePresence>
                  {short && (
                    <motion.div className="badge-s" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                      ▼
                    </motion.div>
                  )}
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
          <span style={{ fontSize: 26 }}>📉</span>
          <div className="small">
            <b style={{ color: 'var(--ice)' }}>{t.squad.lsTitle}</b> {t.squad.lsText}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="row" style={{ gap: 12 }}>
          <span style={{ fontSize: 26 }}>🏟️</span>
          <div className="small">
            <b style={{ color: 'var(--ice)' }}>{t.squad.venueHome}</b> {t.squad.venueHomeText1} <b className="gold">2,5×</b> {t.squad.venueHomeText2}{' '}
            <b className="lime">{t.squad.pressure}</b>. <b style={{ color: 'var(--ice)' }}>{t.squad.venueAway}</b>, {t.squad.venueAwayText}
          </div>
        </div>
      </div>

      <Sheet open={!!selAsset && !market} onClose={() => setSelected(null)}>
        {selAsset && pick && (
          <ScoutBody
            asset={selAsset}
            short={sideOf(pick) === 'short'}
            footer={
              <PickControls
                pick={pick}
                captain={lineup.captain === pick.assetId}
                onWeight={(w) => setLineup(setWeight(lineup, pick.assetId, w))}
                onSide={() => {
                  const next = toggleSide(lineup, pick.assetId);
                  setLineup(next);
                  const nowShort = sideOf(next.picks.find((p) => p.assetId === pick.assetId)!) === 'short';
                  if (nowShort) haptic.bad();
                  else haptic.goal();
                  ping(nowShort ? 520 : 1040);
                  notify(nowShort ? t.squad.nowShort(selAsset.symbol) : t.squad.nowLong(selAsset.symbol));
                }}
                onCaptain={() => {
                  setLineup({ ...lineup, captain: pick.assetId });
                  haptic.goal();
                  notify(t.squad.newCaptain(selAsset.symbol));
                }}
                onMarket={() => setMarket(pick.position)}
              />
            }
          />
        )}
      </Sheet>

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
                <button className="btn ghost" onClick={() => setCandidate(null)}>{t.common.back}</button>
                <button className="btn primary block" onClick={() => hire(candidate)}>{t.squad.hire(candidate.price)}</button>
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
  onSide,
  onCaptain,
  onMarket,
}: {
  pick: Pick;
  captain: boolean;
  onWeight: (w: number) => void;
  onSide: () => void;
  onCaptain: () => void;
  onMarket: () => void;
}) {
  const { t } = useI18n();
  const short = sideOf(pick) === 'short';
  return (
    <div className="mt16">
      <div className="eyebrow">{t.squad.direction}</div>
      <div className="side-switch mt8" role="radiogroup">
        <button className={!short ? 'on long' : ''} onClick={() => short && onSide()} role="radio" aria-checked={!short}>
          {!short && <motion.span layoutId="side-pill" className="pill long" />}
          <b>▲ {t.common.long}</b>
          <span>{t.squad.longHint}</span>
        </button>
        <button className={short ? 'on short' : ''} onClick={() => !short && onSide()} role="radio" aria-checked={short}>
          {short && <motion.span layoutId="side-pill" className="pill short" />}
          <b>▼ {t.common.short}</b>
          <span>{t.squad.shortHint}</span>
        </button>
      </div>

      <div className="row between mt16">
        <span className="eyebrow">{t.squad.weight}</span>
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
      <p className="small muted" style={{ margin: '0 0 12px' }}>{t.squad.weightHint}</p>
      <div className="row">
        <button className={`btn ${captain ? 'gold' : 'ghost'}`} style={{ flex: 1 }} onClick={onCaptain} disabled={captain}>
          {captain ? t.squad.captain : t.squad.makeCaptain}
        </button>
        <button className="btn primary" style={{ flex: 1 }} onClick={onMarket}>{t.squad.swap}</button>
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
  const { t } = useI18n();
  const [sort, setSort] = useState<'price' | 'change' | 'risk'>('price');
  const div = DIVISIONS.D;
  const list = assets
    .filter((a) => a.position === position && !current.includes(a.id))
    .sort((a, b) => (sort === 'price' ? a.price - b.price : sort === 'change' ? b.change24h - a.change24h : a.volatility - b.volatility));
  return (
    <div>
      <div className="eyebrow">{t.squad.marketEyebrow(t.positions[position])}</div>
      <h2 className="mt8">{t.positionHints[position]}</h2>
      <div className="tabs mt12">
        <button className={sort === 'price' ? 'on' : ''} onClick={() => setSort('price')}>{t.squad.sortCheap}</button>
        <button className={sort === 'change' ? 'on' : ''} onClick={() => setSort('change')}>{t.squad.sortHot}</button>
        <button className={sort === 'risk' ? 'on' : ''} onClick={() => setSort('risk')}>{t.squad.sortSafe}</button>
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
                  {t.risk[a.risk]} · <span className={a.change24h >= 0 ? 'up' : 'down'}>{fmtPct(a.change24h)}</span> · {fmtCompact(a.mcap)}
                </div>
              </div>
              <span className="small down">{overCap ? t.squad.overCap(div.maxPrice ?? 0) : overBudget ? t.squad.noBudget : ''}</span>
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
