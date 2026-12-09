import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { botLineup, FriendlyMatch, type FriendlyEvent, type FriendlyState, type Lineup } from '@engine';
import { useGame } from '../lib/store';
import { intradaySeries, livePrices, pool } from '../lib/market';
import { BOT_IDS, fmtPct, toPool, USER_CLUB } from '../lib/squad';
import { useI18n } from '../lib/i18n';
import { CgCredit, Scoreboard } from '../components/ui';
import { crowd, goalBurst, haptic, ping, whistle } from '../lib/fx';

type Mode = 'replay' | 'live';
const REPLAY_POINTS = 15; // 14 intervalos de 5 min = 70 min de mercado real
const REPLAY_MS = 120_000;
const LIVE_TICK_MS = 15_000;
const DURATION = 900;

const ICON: Record<FriendlyEvent['kind'], string> = {
  kickoff: '📣',
  goal: '⚽',
  var: '📺',
  sprint: '⚡',
  save: '🧤',
  own_goal: '🤦',
  final: '🏁',
};

export default function Friendly() {
  const { assets, lineup, byId, loading } = useGame();
  const { t, club } = useI18n();
  const [rival, setRival] = useState(() => BOT_IDS[Math.floor(Math.random() * BOT_IDS.length)]!);
  const [phase, setPhase] = useState<'setup' | 'loading' | 'playing' | 'done'>('setup');
  const [mode, setMode] = useState<Mode>('replay');
  const [state, setState] = useState<FriendlyState | null>(null);
  const [events, setEvents] = useState<FriendlyEvent[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const match = useRef<FriendlyMatch | null>(null);
  const timer = useRef<number | null>(null);

  const rivalLineup: Lineup | null = useMemo(
    () => (assets.length ? botLineup(rival, toPool(assets), `amistoso-${rival}`) : null),
    [assets, rival],
  );

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  const react = (fresh: FriendlyEvent[]) => {
    if (!fresh.length) return;
    setEvents((e) => [...fresh.slice().reverse(), ...e]);
    for (const ev of fresh) {
      if (ev.kind === 'goal' && ev.side === 'A') {
        haptic.goal();
        crowd(1);
        goalBurst(0.3, 0.3);
        setFlash(t.friendly.goal);
        setTimeout(() => setFlash(null), 1200);
      } else if (ev.kind === 'goal') {
        haptic.bad();
        crowd(0.5);
      } else if (ev.kind === 'sprint') {
        haptic.chain();
        ping(1200);
      } else if (ev.kind === 'own_goal' || ev.kind === 'var') {
        haptic.bad();
      } else if (ev.kind === 'save') {
        haptic.tap();
        ping(700);
      } else if (ev.kind === 'final') {
        whistle(true);
      }
    }
  };

  const start = async () => {
    if (!lineup || !rivalLineup) return;
    setErr(null);
    setEvents([]);
    setPhase('loading');
    const ids = [...new Set([...lineup.picks, ...rivalLineup.picks].map((p) => p.assetId))];
    try {
      if (mode === 'replay') {
        const series = await pool(ids, 8, async (id) => [id, (await intradaySeries(id)).slice(-REPLAY_POINTS)] as const);
        const frames = Array.from({ length: REPLAY_POINTS }, (_, i) => Object.fromEntries(series.map(([id, s]) => [id, (s[i] ?? s.at(-1)!)[1]])));
        const m = new FriendlyMatch(lineup, rivalLineup, frames[0]!);
        match.current = m;
        setEvents([...m.events]);
        setState(m.current);
        setPhase('playing');
        whistle();
        let i = 0;
        timer.current = window.setInterval(() => {
          i++;
          const fresh = m.tick(Math.round((i * DURATION) / (REPLAY_POINTS - 1)), frames[i]!);
          setState(m.current);
          react(fresh);
          if (m.current.finished || i >= REPLAY_POINTS - 1) {
            clearInterval(timer.current!);
            timer.current = null;
            setPhase('done');
          }
        }, REPLAY_MS / (REPLAY_POINTS - 1));
      } else {
        const start = await livePrices(ids);
        const m = new FriendlyMatch(lineup, rivalLineup, start);
        match.current = m;
        setEvents([...m.events]);
        setState(m.current);
        setPhase('playing');
        whistle();
        const t0 = Date.now();
        timer.current = window.setInterval(async () => {
          try {
            const p = await livePrices(ids);
            const fresh = m.tick(Math.round((Date.now() - t0) / 1000), p);
            setState(m.current);
            react(fresh);
            if (m.current.finished) {
              clearInterval(timer.current!);
              timer.current = null;
              setPhase('done');
            }
          } catch {
            /* um tick perdido não para o jogo */
          }
        }, LIVE_TICK_MS);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase('setup');
    }
  };

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPhase('setup');
    setState(null);
  };

  if (loading || !lineup || !rivalLineup) return <div className="skeleton mt16" style={{ height: 300 }} />;

  const minute = state ? Math.min(15, Math.floor(state.t / 60)) : 0;
  const total = Math.abs(state?.ret.A ?? 0) + Math.abs(state?.ret.B ?? 0) || 1;

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow" style={{ color: 'var(--blue)' }}>{t.friendly.eyebrow}</div>
          <h2 className="mt8">{t.friendly.title}</h2>
        </div>
        {phase === 'playing' && <span className="chip red"><span className="dot" /> {t.friendly.live}</span>}
      </div>

      <div className="stack mt16">
        <Scoreboard
          home={USER_CLUB}
          away={rival}
          homeGoals={state?.score.A ?? 0}
          awayGoals={state?.score.B ?? 0}
          flash={flash}
          top={<span className="clock">⏱ {String(minute).padStart(2, '0')}'</span>}
          bottom={
            <>
              <div className="momentum">
                <motion.div className="a" animate={{ width: `${(Math.max(0, state?.ret.A ?? 0) / total) * 50 + 25}%` }} />
                <motion.div className="b" animate={{ width: `${(Math.max(0, state?.ret.B ?? 0) / total) * 50 + 25}%` }} />
              </div>
              <div className="row between small mono mt8">
                <span className={(state?.ret.A ?? 0) >= 0 ? 'up' : 'down'}>{fmtPct(state?.ret.A ?? 0, 3)}</span>
                <span className="muted">{state?.counterAttack ? t.friendly.counter : t.friendly.goalRule}</span>
                <span className={(state?.ret.B ?? 0) >= 0 ? 'up' : 'down'}>{fmtPct(state?.ret.B ?? 0, 3)}</span>
              </div>
            </>
          }
        />

        {phase === 'setup' && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="stack">
            <div className="card">
              <div className="row between">
                <div>
                  <div className="eyebrow">{t.friendly.rival}</div>
                  <h3 className="mt8">{club(rival)}</h3>
                </div>
                <button className="btn ghost sm" onClick={() => (haptic.tap(), setRival(BOT_IDS[Math.floor(Math.random() * BOT_IDS.length)]!))}>{t.friendly.draw}</button>
              </div>
              <div className="row mt12" style={{ flexWrap: 'wrap', gap: 6 }}>
                {rivalLineup.picks.map((p) => (
                  <span key={p.assetId} className={`chip ${p.side === 'short' ? 'red' : ''}`} style={{ padding: '3px 8px' }}>
                    {p.side === 'short' && '▼ '}
                    {byId.get(p.assetId)?.symbol} {rivalLineup.captain === p.assetId && '⭐'}
                  </span>
                ))}
              </div>
            </div>
            <div className="tabs">
              <button className={mode === 'replay' ? 'on' : ''} onClick={() => setMode('replay')}>{t.friendly.replay}</button>
              <button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')}>{t.friendly.liveMode}</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {mode === 'replay'
                ? t.friendly.replayText
                : t.friendly.liveText}
            </p>
            {err && <div className="card" style={{ borderColor: 'var(--red)' }}>⚠️ {err}</div>}
            <button className="btn primary block" onClick={start}>{t.friendly.start}</button>
          </motion.div>
        )}

        {phase === 'loading' && <div className="skeleton" style={{ height: 120 }} />}

        {(phase === 'playing' || phase === 'done') && (
          <div className="card">
            <div className="row between">
              <h3>{t.friendly.commentary}</h3>
              {phase === 'playing' && <button className="btn ghost sm" onClick={stop}>{t.friendly.stop}</button>}
            </div>
            <div className="feed mt12">
              <AnimatePresence initial={false}>
                {events.map((ev, i) => (
                  <motion.div
                    key={`${ev.t}-${ev.kind}-${ev.side}-${ev.assetId}-${events.length - i}`}
                    className={`ev ${ev.kind}`}
                    initial={{ opacity: 0, x: -20, height: 0 }}
                    animate={{ opacity: 1, x: 0, height: 'auto' }}
                    transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                  >
                    <span>{ICON[ev.kind]}</span>
                    <span>{t.friendly.event(ev, club(ev.side === 'B' ? rival : USER_CLUB), (ev.assetId && byId.get(ev.assetId)?.symbol) || '')}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}

        {(phase === 'playing' || phase === 'done') && <CgCredit />}
        {phase === 'done' && match.current && <Clipboard m={match.current} onAgain={() => setPhase('setup')} />}
      </div>
    </div>
  );
}

function Clipboard({ m, onAgain }: { m: FriendlyMatch; onAgain: () => void }) {
  const { byId } = useGame();
  const { t } = useI18n();
  const c = m.clipboard('A');
  const mvp = byId.get(c.mvp.assetId);
  const anchor = byId.get(c.anchor.assetId);
  return (
    <motion.div className="card glow" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
      <div className="eyebrow lime">{t.friendly.clipboard}</div>
      <div className="grid2 mt12">
        <div className="stat">
          <div className="eyebrow">{t.friendly.mvp}</div>
          <div className="row mt8">
            {mvp && <img src={mvp.image} alt="" style={{ width: 28, height: 28, borderRadius: '50%', background: '#fff' }} />}
            <b style={{ color: 'var(--ice)' }}>{mvp?.symbol}</b>
          </div>
          <div className="small up mono">{fmtPct(c.mvp.raw, 3)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.friendly.anchor}</div>
          <div className="row mt8">
            {anchor && <img src={anchor.image} alt="" style={{ width: 28, height: 28, borderRadius: '50%', background: '#fff' }} />}
            <b style={{ color: 'var(--ice)' }}>{anchor?.symbol}</b>
          </div>
          <div className="small down mono">{fmtPct(c.anchor.raw, 3)}</div>
        </div>
      </div>
      <div className="eyebrow mt16">{t.friendly.sameSquad}</div>
      <div className="grid2 mt8">
        <div className="stat">
          <div className="small">{t.friendly.atHome}</div>
          <div className={`v ${c.homeRet >= 0 ? 'up' : 'down'}`}>{fmtPct(c.homeRet, 3)}</div>
        </div>
        <div className="stat">
          <div className="small">{t.friendly.awayLbl}</div>
          <div className={`v ${c.awayRet >= 0 ? 'up' : 'down'}`}>{fmtPct(c.awayRet, 3)}</div>
        </div>
      </div>
      <button className="btn primary block mt16" onClick={onAgain}>{t.friendly.rematch}</button>
    </motion.div>
  );
}
