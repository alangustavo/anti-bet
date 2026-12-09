import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { botLineup, sideOf, type Lineup, type Position } from '@engine';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { BOT_IDS, CLUB_COLORS, CLUB_IDS, sideCount, toPool, USER_CLUB } from '../lib/squad';
import { Crest, rise, Sheet, stagger } from '../components/ui';
import { haptic } from '../lib/fx';
import type { Asset } from '../lib/market';

const POS_ORDER: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
const utcDay = () => new Date().toISOString().slice(0, 10);

/** Escalações de hoje: as 19 dos bots (determinísticas pelo dia UTC) + a do usuário. */
function useTodayLineups(): Record<string, Lineup> {
  const { assets, lineup } = useGame();
  const day = utcDay();
  return useMemo(() => {
    if (!assets.length || !lineup) return {};
    const pool = toPool(assets);
    const out: Record<string, Lineup> = { [USER_CLUB]: lineup };
    for (const id of BOT_IDS) out[id] = botLineup(id, pool, 'D', `dia-${day}-${id}`);
    return out;
  }, [assets, lineup, day]);
}

function Countdown() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  const left = Math.max(0, Math.floor((next.getTime() - now) / 1000));
  const parts = [Math.floor(left / 3600), Math.floor((left % 3600) / 60), left % 60].map((n) => String(n).padStart(2, '0'));
  return (
    <div className="countdown">
      <span>{parts[0]}</span>
      <i>:</i>
      <span>{parts[1]}</span>
      <i>:</i>
      <motion.span key={parts[2]} initial={{ y: -6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }}>
        {parts[2]}
      </motion.span>
    </div>
  );
}

interface Consensus {
  asset: Asset;
  score: number;
  coaches: number;
}

function consensus(lineups: Lineup[], byId: Map<string, Asset>): { longs: Consensus[]; shorts: Consensus[] } {
  const acc = new Map<string, { long: number; short: number; nl: number; ns: number }>();
  for (const l of lineups) {
    for (const p of l.picks) {
      const e = acc.get(p.assetId) ?? { long: 0, short: 0, nl: 0, ns: 0 };
      // O capitão pesa o dobro: é a maior convicção do técnico.
      const w = p.weight * (l.captain === p.assetId ? 2 : 1);
      if (sideOf(p) === 'short') {
        e.short += w;
        e.ns++;
      } else {
        e.long += w;
        e.nl++;
      }
      acc.set(p.assetId, e);
    }
  }
  const rows = [...acc.entries()].filter(([id]) => byId.has(id));
  const longs = rows
    .filter(([, e]) => e.long > 0)
    .map(([id, e]) => ({ asset: byId.get(id)!, score: e.long, coaches: e.nl }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const shorts = rows
    .filter(([, e]) => e.short > 0)
    .map(([id, e]) => ({ asset: byId.get(id)!, score: e.short, coaches: e.ns }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  return { longs, shorts };
}

function ConsensusList({ title, rows, color, max }: { title: string; rows: Consensus[]; color: string; max: number }) {
  const { t } = useI18n();
  return (
    <div>
      <div className="eyebrow" style={{ color }}>{title}</div>
      <div className="consensus mt8">
        {rows.length === 0 && <span className="small muted">—</span>}
        {rows.map((r, i) => (
          <div className="crow" key={r.asset.id}>
            <img src={r.asset.image} alt="" />
            <b style={{ color: 'var(--ice)' }}>{r.asset.symbol}</b>
            <div className="cbar" title={t.sponsor.conviction}>
              <motion.div
                style={{ background: color }}
                initial={{ width: 0 }}
                whileInView={{ width: `${(r.score / max) * 100}%` }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, type: 'spring', stiffness: 90, damping: 16 }}
              />
            </div>
            <span className="small muted mono" style={{ textAlign: 'right' }}>{t.sponsor.coaches(r.coaches)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface CoachRow {
  clubId: string;
  rank: number | null;
  points: number | null;
  record: string | null;
  form: ('W' | 'D' | 'L')[];
}

function useCoaches(): CoachRow[] {
  const { lastSeason } = useGame();
  return useMemo(() => {
    if (!lastSeason) return CLUB_IDS.map((clubId) => ({ clubId, rank: null, points: null, record: null, form: [] }));
    const table = lastSeason.rounds.at(-1)!.table;
    return table.map((r, i) => {
      const form = lastSeason.rounds.slice(-5).map((round) => {
        const m = round.matches.find((x) => x.home === r.clubId || x.away === r.clubId)!;
        const mine = m.home === r.clubId ? m.result.homeGoals : m.result.awayGoals;
        const theirs = m.home === r.clubId ? m.result.awayGoals : m.result.homeGoals;
        return mine > theirs ? 'W' : mine === theirs ? 'D' : 'L';
      });
      return { clubId: r.clubId, rank: i + 1, points: r.points, record: `${r.wins}-${r.draws}-${r.losses}`, form };
    });
  }, [lastSeason]);
}

function LineupSheet({ clubId, lineup, onClose }: { clubId: string | null; lineup: Lineup | null; onClose: () => void }) {
  const { byId, setLineup, notify } = useGame();
  const { t, club } = useI18n();
  return (
    <Sheet open={!!clubId && !!lineup} onClose={onClose}>
      {clubId && lineup && (
        <div>
          <div className="row" style={{ gap: 12 }}>
            <Crest club={clubId} size={44} />
            <div>
              <h3>{t.sponsor.sheetTitle(club(clubId))}</h3>
              <div className="small muted">🔒 {t.sponsor.sheetLocked}</div>
            </div>
          </div>
          <div className="stack mt16" style={{ gap: 6 }}>
            {POS_ORDER.map((pos) => (
              <div key={pos}>
                <div className="eyebrow">{t.positions[pos]}</div>
                <div className="stack mt8" style={{ gap: 4 }}>
                  {lineup.picks
                    .filter((p) => p.position === pos)
                    .map((p) => {
                      const a = byId.get(p.assetId);
                      const short = sideOf(p) === 'short';
                      return (
                        <div key={p.assetId} className="row between small" style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,.04)' }}>
                          <span className="row" style={{ gap: 8 }}>
                            {a && <img src={a.image} alt="" style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff' }} />}
                            <b style={{ color: 'var(--ice)' }}>{a?.symbol ?? p.assetId}</b>
                            {lineup.captain === p.assetId && <span>⭐</span>}
                          </span>
                          <span className="row" style={{ gap: 8 }}>
                            <span className="mono">{(p.weight * 100).toFixed(1)}%</span>
                            <span className={`side-tag ${short ? 'short' : 'long'}`}>{short ? `▼ ${t.common.short}` : `▲ ${t.common.long}`}</span>
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
          {clubId !== USER_CLUB && (
            <button
              className="btn primary block mt16"
              onClick={() => {
                haptic.goal();
                setLineup({ ...lineup, clubId: USER_CLUB, picks: lineup.picks.map((p) => ({ ...p })) });
                notify(t.sponsor.used);
                onClose();
              }}
            >
              📋 {t.sponsor.useIt}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default function Sponsor() {
  const { byId, loading, lastSeason, notify } = useGame();
  const { t, club, lang } = useI18n();
  const today = useTodayLineups();
  const coaches = useCoaches();
  const [open, setOpen] = useState<string | null>(null);
  const [sponsored, setSponsored] = useState<Set<string>>(new Set());

  const board = useMemo(() => consensus(Object.values(today), byId), [today, byId]);
  const max = Math.max(...board.longs.map((r) => r.score), ...board.shorts.map((r) => r.score), 0.0001);
  const dayLabel = new Date().toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' });

  if (loading || !Object.keys(today).length) return <div className="skeleton mt16" style={{ height: 300 }} />;

  const tiers = [
    { name: t.sponsor.tierCoach, text: t.sponsor.tierCoachText, price: '$5', ico: '🧑‍🏫', hot: false },
    { name: t.sponsor.tierLeague, text: t.sponsor.tierLeagueText, price: '$29', ico: '🏟️', hot: true },
    { name: t.sponsor.tierCup, text: t.sponsor.tierCupText, price: '$99', ico: '🏆', hot: false },
  ];

  return (
    <motion.div variants={stagger} initial="hidden" animate="show">
      <motion.div variants={rise} style={{ marginTop: 4 }}>
        <div className="eyebrow gold">{t.sponsor.eyebrow}</div>
        <h2 className="mt8">{t.sponsor.title}</h2>
        <p className="muted small" style={{ margin: '8px 0 0' }}>{t.sponsor.lead}</p>
      </motion.div>

      <div className="stack mt16">
        <motion.div variants={rise} className="card gold-glow">
          <div className="eyebrow">{t.sponsor.countdown}</div>
          <div className="mt8">
            <Countdown />
          </div>
          <div className="tip mt12">
            <span>🔒</span>
            <span>
              <b style={{ color: 'var(--ice)' }}>{t.sponsor.blindTitle}</b> {t.sponsor.blindText}
            </span>
          </div>
        </motion.div>

        <motion.div variants={rise}>
          <h3>{t.sponsor.tiers}</h3>
          <div className="stack mt8" style={{ gap: 8 }}>
            {tiers.map((tier) => (
              <div key={tier.name} className={`tier ${tier.hot ? 'hot' : ''}`}>
                <div className="row between">
                  <b style={{ color: 'var(--ice)', fontSize: 16 }}>
                    {tier.ico} {tier.name}
                  </b>
                  <span className="price-tag">
                    {tier.price} <span className="small muted">{t.sponsor.perSeason}</span>
                  </span>
                </div>
                <p className="small muted" style={{ margin: '4px 0 0' }}>{tier.text}</p>
                <div className="small lime mt8">💰 80% {t.sponsor.toPrizes}</div>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div variants={rise} className="card glow">
          <div className="row between">
            <h3>{t.sponsor.consensusTitle}</h3>
            <span className="chip gold">{t.sponsor.dayLabel(dayLabel)}</span>
          </div>
          <p className="small muted" style={{ margin: '6px 0 14px' }}>{t.sponsor.consensusText(Object.keys(today).length)}</p>
          <div className="stack" style={{ gap: 16 }}>
            <ConsensusList title={`▲ ${t.sponsor.longs}`} rows={board.longs} color="var(--lime)" max={max} />
            <ConsensusList title={`▼ ${t.sponsor.shorts}`} rows={board.shorts} color="var(--red)" max={max} />
          </div>
        </motion.div>

        <motion.div variants={rise} className="card">
          <h3>{t.sponsor.coachesTitle}</h3>
          <p className="small muted" style={{ margin: '6px 0 12px' }}>{lastSeason ? t.sponsor.coachesText : t.sponsor.noHistory}</p>
          <div className="stack" style={{ gap: 6 }}>
            {coaches.map((c, i) => {
              const l = today[c.clubId];
              const sc = l ? sideCount(l) : { long: 0, short: 0 };
              const isMe = c.clubId === USER_CLUB;
              const isSponsored = sponsored.has(c.clubId);
              return (
                <motion.div
                  key={c.clubId}
                  className={`coach ${c.rank !== null && c.rank <= 3 ? 'top' : ''}`}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i, 12) * 0.03 }}
                  style={isMe ? { borderColor: 'rgba(200,255,61,.4)' } : undefined}
                >
                  <span className="rank">{c.rank ?? '·'}</span>
                  <Crest club={c.clubId} size={34} />
                  <button style={{ textAlign: 'left', minWidth: 0 }} onClick={() => (haptic.tap(), setOpen(c.clubId))}>
                    <div style={{ color: 'var(--ice)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {club(c.clubId)} {isMe && <span className="small lime">· {t.sponsor.you}</span>}
                    </div>
                    <div className="row small muted" style={{ gap: 8 }}>
                      {c.points !== null && (
                        <span className="mono">
                          {c.points} {t.sponsor.pts} · {c.record}
                        </span>
                      )}
                      <span className="mono">
                        <span className="lime">{sc.long}L</span> · <span className="down">{sc.short}S</span>
                      </span>
                      {c.form.length > 0 && (
                        <span className="form">
                          {c.form.map((f, k) => (
                            <i key={k} style={{ background: f === 'W' ? 'var(--lime)' : f === 'D' ? 'var(--muted)' : 'var(--red)' }} />
                          ))}
                        </span>
                      )}
                    </div>
                  </button>
                  {isMe ? (
                    <button className="btn ghost sm" onClick={() => setOpen(c.clubId)}>👁️</button>
                  ) : (
                    <button
                      className={`btn sm ${isSponsored ? 'ghost' : 'primary'}`}
                      style={{ borderColor: CLUB_COLORS[c.clubId] }}
                      onClick={() => {
                        haptic.tap();
                        setSponsored((s) => new Set(s).add(c.clubId));
                        notify(t.sponsor.sponsored(club(c.clubId)));
                        setOpen(c.clubId);
                      }}
                    >
                      {isSponsored ? '✓' : t.sponsor.sponsorBtn}
                    </button>
                  )}
                </motion.div>
              );
            })}
          </div>
        </motion.div>

        <motion.div variants={rise} className="tip">
          <span>⛓️</span>
          <span>{t.sponsor.prototype}</span>
        </motion.div>
      </div>

      <LineupSheet clubId={open} lineup={open ? (today[open] ?? null) : null} onClose={() => setOpen(null)} />
    </motion.div>
  );
}
