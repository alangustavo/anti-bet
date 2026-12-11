import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  assetEdges,
  botLineup,
  pickPatterns,
  shortShare,
  coachDossier,
  dayCup,
  dayCupPrizes,
  DAY_CUP,
  sideOf,
  SPONSORSHIP,
  type CupStage,
  type CupTie,
  type AssetEdge,
  type DayCupResult,
  type Dossier,
  type Lineup,
  type Position,
  type Returns,
} from '@engine';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { ALL_COACHES, fmtPct, leagueOf, toPool, USER_CLUB } from '../lib/squad';
import { buildSeason, type SeasonData } from '../lib/season';
import { loadCategories, type Category } from '../lib/categories';
import { intradaySeries, pool, type Asset } from '../lib/market';
import { CgCredit, Crest, rise, Sheet, Sparkline, stagger } from '../components/ui';
import { championship, haptic, ping, whistle } from '../lib/fx';

/** Valores de protótipo (USD). */
const COACH_PRICE = 49;
const LEAGUE_PRICE = 199;
const POTS = [100, 250, 500];

const POS_ORDER: Position[] = ['GK', 'DEF', 'MID', 'FWD'];
const utcDay = () => new Date().toISOString().slice(0, 10);
const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;

type Tab = 'coaches' | 'league' | 'cup';

// ------------------------------------------------------------------ dados

interface Contracts {
  coaches: string[];
  league: boolean;
}

function useContracts() {
  const [c, setC] = useState<Contracts>(() => {
    try {
      return { coaches: [], league: false, ...JSON.parse(localStorage.getItem('antibet:contracts') ?? '{}') };
    } catch {
      return { coaches: [], league: false };
    }
  });
  const save = (n: Contracts) => {
    setC(n);
    localStorage.setItem('antibet:contracts', JSON.stringify(n));
  };
  const canSee = useCallback((id: string) => id === USER_CLUB || c.coaches.includes(id) || (c.league && leagueOf(id) === 1), [c]);
  return {
    contracts: c,
    canSee,
    signCoach: (id: string) => save({ ...c, coaches: [...new Set([...c.coaches, id])] }),
    signLeague: () => save({ ...c, league: true }),
  };
}

/** Histórico da temporada: reaproveita o do Modo Demo ou monta um com 38 dias reais. */
export function useSeasonHistory() {
  const { assets, lineup, lastSeason, setLastSeason } = useGame();
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (lastSeason || !assets.length || !lineup) return;
    let alive = true;
    buildSeason(assets, lineup, 0, (d, n) => alive && setProgress([d, n]))
      .then((s) => alive && setLastSeason(s))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [assets, lineup, lastSeason, setLastSeason]);
  return { season: lastSeason, progress, err };
}

function useCategoryMap() {
  const [map, setMap] = useState<Map<string, Category> | null>(null);
  useEffect(() => {
    loadCategories()
      .then(setMap)
      .catch(() => setMap(new Map()));
  }, []);
  return map;
}

/** Configuração de hoje de cada técnico: bots determinísticos pelo dia UTC + a do usuário. */
function useTodayLineups(): Record<string, Lineup> {
  const { assets, lineup } = useGame();
  const day = utcDay();
  return useMemo(() => {
    if (!assets.length || !lineup) return {};
    const p = toPool(assets);
    const out: Record<string, Lineup> = { [USER_CLUB]: lineup };
    for (const id of ALL_COACHES) if (id !== USER_CLUB) out[id] = botLineup(id, p, `dia-${day}-${id}`);
    return out;
  }, [assets, lineup, day]);
}

// ------------------------------------------------------------------ peças visuais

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

/** Bloco de dado fechado: placeholder borrado + cadeado com o botão do contrato. */
function Locked({ title, text, cta, onSign }: { title: string; text: string; cta: string; onSign: () => void }) {
  return (
    <div className="locked-box">
      <div className="ghost" aria-hidden>
        {[82, 64, 91, 47, 73, 58].map((w, i) => (
          <div key={i} className="ghost-bar" style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="lock">
        <div style={{ fontSize: 30 }}>🔒</div>
        <b style={{ color: 'var(--ice)' }}>{title}</b>
        <p className="small muted" style={{ margin: '4px 0 10px', maxWidth: 300 }}>{text}</p>
        <button className="btn primary sm" onClick={onSign}>{cta}</button>
      </div>
    </div>
  );
}

function SideTag({ short }: { short: boolean }) {
  const { t } = useI18n();
  return <span className={`side-tag ${short ? 'short' : 'long'}`}>{short ? `▼ ${t.common.short}` : `▲ ${t.common.long}`}</span>;
}

function LeagueTag({ id }: { id: string }) {
  const { t } = useI18n();
  return <span className="chip" style={{ padding: '1px 7px', fontSize: 10.5 }}>{t.sponsor.league(leagueOf(id))}</span>;
}

// ------------------------------------------------------------------ dossiê

function DossierBody({ clubId, dossier, today, cats }: { clubId: string; dossier: Dossier; today: Lineup | undefined; cats: Map<string, Category> | null }) {
  const { t } = useI18n();
  const { byId, notify } = useGame();
  const catLabel = (id: string) => t.categories[cats?.get(id) ?? 'other'] ?? t.categories.other;
  const maxContrib = Math.max(...dossier.byGroup.map((g) => Math.abs(g.contribution)), 1e-9);

  const exportCsv = async () => {
    if (!today) return;
    const rows = today.picks.map((p) => [byId.get(p.assetId)?.symbol ?? p.assetId, p.assetId, sideOf(p), (p.weight * 100).toFixed(2)].join(','));
    const csv = ['symbol,coingecko_id,side,weight_pct', ...rows].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      haptic.tap();
      notify(t.sponsor.exported);
    } catch {
      /* sem permissão de clipboard: nada a fazer */
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="grid3">
        <div className="stat">
          <div className="eyebrow">{t.sponsor.maxDrawdown}</div>
          <div className="v down">{fmtPct(dossier.maxDrawdown)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.sponsor.positiveDays}</div>
          <div className="v">{dossier.positiveDays}/{dossier.days}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.sponsor.volatility}</div>
          <div className="v">{(dossier.volatility * 100).toFixed(2)}%</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.sponsor.bestDay}</div>
          <div className="v up">{fmtPct(dossier.bestDay)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.sponsor.worstDay}</div>
          <div className="v down">{fmtPct(dossier.worstDay)}</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.sponsor.totalReturn}</div>
          <div className={`v ${dossier.totalReturn >= 0 ? 'up' : 'down'}`}>{fmtPct(dossier.totalReturn)}</div>
        </div>
      </div>

      <div>
        <div className="eyebrow">{t.sponsor.equity}</div>
        <div className="mt8">
          <Sparkline data={dossier.equity} up={dossier.totalReturn >= 0} height={70} />
        </div>
      </div>

      <div>
        <div className="eyebrow">{t.sponsor.whereHits}</div>
        <p className="small muted" style={{ margin: '4px 0 8px' }}>{t.sponsor.whereHitsText}</p>
        <div className="stack" style={{ gap: 6 }}>
          {dossier.byGroup.map((g, i) => (
            <div className="hitrow" key={g.key}>
              <span>{t.categories[g.key] ?? g.key}</span>
              <div className="cbar">
                <motion.div
                  style={{ background: g.contribution >= 0 ? 'var(--lime)' : 'var(--red)', opacity: 0.4 + 0.6 * (Math.abs(g.contribution) / maxContrib) }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(g.hits / g.total) * 100}%` }}
                  transition={{ delay: i * 0.05, type: 'spring', stiffness: 90, damping: 16 }}
                />
              </div>
              <span className="mono small" style={{ textAlign: 'right' }}>
                {Math.round((g.hits / g.total) * 100)}% · <span className={g.contribution >= 0 ? 'up' : 'down'}>{fmtPct(g.contribution, 1)}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="eyebrow">{t.sponsor.bySide}</div>
        <div className="grid2 mt8">
          {(['long', 'short'] as const).map((s) => {
            const g = dossier.bySide[s];
            return (
              <div className="stat" key={s}>
                <SideTag short={s === 'short'} />
                <div className="v mt8">{g.total ? `${Math.round((g.hits / g.total) * 100)}%` : '—'}</div>
                <div className="small muted">
                  {t.sponsor.hit} · <span className={g.contribution >= 0 ? 'up' : 'down'}>{fmtPct(g.contribution, 1)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {today && (
        <div>
          <div className="row between">
            <div className="eyebrow">{t.sponsor.todaySetup}</div>
            <span className="small muted">🔓 {t.sponsor.todayRevealed}</span>
          </div>
          <div className="stack mt8" style={{ gap: 4 }}>
            {POS_ORDER.flatMap((pos) =>
              today.picks
                .filter((p) => p.position === pos)
                .map((p) => {
                  const a = byId.get(p.assetId);
                  return (
                    <div key={p.assetId} className="row between small" style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,.04)' }}>
                      <span className="row" style={{ gap: 8, minWidth: 0 }}>
                        {a && <img src={a.image} alt="" style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff' }} />}
                        <b style={{ color: 'var(--ice)' }}>{a?.symbol ?? p.assetId}</b>
                        {today.captain === p.assetId && <span>⭐</span>}
                        <span className="muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{catLabel(p.assetId)}</span>
                      </span>
                      <span className="row" style={{ gap: 8 }}>
                        <span className="mono">{(p.weight * 100).toFixed(1)}%</span>
                        <SideTag short={sideOf(p) === 'short'} />
                      </span>
                    </div>
                  );
                }),
            )}
          </div>
          {clubId !== USER_CLUB && (
            <button className="btn ghost block mt12" onClick={exportCsv}>
              {t.sponsor.export}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DossierSheet({
  clubId,
  onClose,
  dossiers,
  today,
  cats,
  points,
  sponsor,
}: {
  clubId: string | null;
  onClose: () => void;
  dossiers: Record<string, Dossier>;
  today: Record<string, Lineup>;
  cats: Map<string, Category> | null;
  points: Record<string, number>;
  sponsor: ReturnType<typeof useContracts>;
}) {
  const { t, club } = useI18n();
  const { notify } = useGame();
  const d = clubId ? dossiers[clubId] : undefined;
  const open = !!clubId && !!d;
  const unlocked = clubId ? sponsor.canSee(clubId) : false;
  return (
    <Sheet open={open} onClose={onClose}>
      {clubId && d && (
        <div>
          <div className="row" style={{ gap: 12 }}>
            <Crest club={clubId} size={46} />
            <div style={{ minWidth: 0 }}>
              <h3>{club(clubId)}</h3>
              <div className="row small muted" style={{ gap: 6 }}>
                <LeagueTag id={clubId} />
                <span>{t.home.divisionName('D')}</span>
                {points[clubId] !== undefined && <span className="mono">· {points[clubId]} {t.sponsor.pts}</span>}
              </div>
            </div>
            <div className="spacer" style={{ flex: 1 }} />
            <div style={{ textAlign: 'right' }}>
              <div className="eyebrow">{t.sponsor.totalReturn}</div>
              <div className={`mono ${d.totalReturn >= 0 ? 'up' : 'down'}`} style={{ fontWeight: 800, fontSize: 18 }}>{fmtPct(d.totalReturn)}</div>
            </div>
          </div>
          {clubId === USER_CLUB && <div className="tip mt12"><span>👀</span><span>{t.sponsor.ownDossier}</span></div>}
          <div className="mt16">
            {unlocked ? (
              <>
                <DossierBody clubId={clubId} dossier={d} today={today[clubId]} cats={cats} />
                <CgCredit />
              </>
            ) : (
              <Locked
                title={`${t.sponsor.contractTitle} · ${usd(COACH_PRICE)} ${t.sponsor.perSeason}`}
                text={t.sponsor.contractText(SPONSORSHIP.seasonRounds)}
                cta={t.sponsor.sign(usd(COACH_PRICE))}
                onSign={() => {
                  haptic.goal();
                  ping(1100);
                  sponsor.signCoach(clubId);
                  notify(t.sponsor.signed(club(clubId)));
                }}
              />
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ aba Técnicos

function CoachesTab({
  dossiers,
  points,
  sponsor,
  onOpen,
}: {
  dossiers: Record<string, Dossier>;
  points: Record<string, number>;
  sponsor: ReturnType<typeof useContracts>;
  onOpen: (id: string) => void;
}) {
  const { t, club } = useI18n();
  const [sort, setSort] = useState<'return' | 'points' | 'consistency'>('return');
  const ids = ALL_COACHES.filter((id) => dossiers[id]).sort((a, b) =>
    sort === 'points'
      ? (points[b] ?? -1) - (points[a] ?? -1) || dossiers[b]!.totalReturn - dossiers[a]!.totalReturn
      : sort === 'consistency'
        ? dossiers[b]!.consistency - dossiers[a]!.consistency
        : dossiers[b]!.totalReturn - dossiers[a]!.totalReturn,
  );
  return (
    <div className="card">
      <p className="small muted" style={{ margin: '0 0 10px' }}>{t.sponsor.coachesText}</p>
      <div className="row" style={{ gap: 6, marginBottom: 10 }}>
        <button className={`chip ${sort === 'return' ? 'lime' : ''}`} onClick={() => setSort('return')}>{t.sponsor.sortReturn}</button>
        <button className={`chip ${sort === 'points' ? 'lime' : ''}`} onClick={() => setSort('points')}>{t.sponsor.sortPoints}</button>
        <button className={`chip ${sort === 'consistency' ? 'lime' : ''}`} onClick={() => setSort('consistency')}>{t.sponsor.sortConsistency}</button>
      </div>
      {sort === 'consistency' && <p className="small muted" style={{ margin: '0 0 10px' }}>{t.sponsor.consistencyText}</p>}
      <div className="stack" style={{ gap: 6 }}>
        {ids.map((id, i) => {
          const d = dossiers[id]!;
          const isMe = id === USER_CLUB;
          const open = sponsor.canSee(id);
          return (
            <motion.button
              key={id}
              className={`coach ${i < 3 ? 'top' : ''}`}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i, 14) * 0.025 }}
              style={isMe ? { borderColor: 'rgba(200,255,61,.4)' } : undefined}
              onClick={() => (haptic.tap(), onOpen(id))}
            >
              <span className="rank">{i + 1}</span>
              <Crest club={id} size={34} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', color: 'var(--ice)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {club(id)} {isMe && <span className="small lime">· {t.sponsor.you}</span>}
                </span>
                <span className="row small muted" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <LeagueTag id={id} />
                  {points[id] !== undefined && <span className="mono" style={{ whiteSpace: 'nowrap' }}>{points[id]} {t.sponsor.pts}</span>}
                  <span className={`mono ${d.totalReturn >= 0 ? 'up' : 'down'}`} style={{ whiteSpace: 'nowrap' }}>{fmtPct(d.totalReturn)}</span>
                  {sort === 'consistency' && (
                    <span className="mono" style={{ whiteSpace: 'nowrap' }}>
                      · {t.sponsor.consistencyShort} {d.consistency.toFixed(2)} · {d.positiveDays}/{d.days} {t.sponsor.upDays}
                    </span>
                  )}
                </span>
              </span>
              <span className="small" style={{ whiteSpace: 'nowrap' }}>{isMe ? '👀' : open ? <span className="lime">{t.sponsor.contracted}</span> : '🔒'}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ aba Liga

interface Consensus {
  asset: Asset;
  score: number;
  coaches: number;
}

function consensus(lineups: Lineup[], byId: Map<string, Asset>) {
  const acc = new Map<string, { long: number; short: number; nl: number; ns: number }>();
  for (const l of lineups) {
    for (const p of l.picks) {
      const e = acc.get(p.assetId) ?? { long: 0, short: 0, nl: 0, ns: 0 };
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
  const top = (k: 'long' | 'short', n: 'nl' | 'ns'): Consensus[] =>
    rows
      .filter(([, e]) => e[k] > 0)
      .map(([id, e]) => ({ asset: byId.get(id)!, score: e[k], coaches: e[n] }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  return { longs: top('long', 'nl'), shorts: top('short', 'ns') };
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
                animate={{ width: `${(r.score / max) * 100}%` }}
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

function EdgeList({ edges }: { edges: AssetEdge[] }) {
  const { t } = useI18n();
  const { byId } = useGame();
  const [all, setAll] = useState(false);
  const [side, setSide] = useState<'all' | 'long' | 'short'>('all');
  const rows = edges.filter((e) => byId.has(e.assetId) && (side === 'all' || e.bestSide === side));
  const shown = all ? rows : rows.slice(0, 10);
  const max = Math.max(...rows.map((e) => e.bestReturn), 1e-4);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 6, marginBottom: 4 }}>
        {(['all', 'long', 'short'] as const).map((k) => (
          <button key={k} className={`chip ${side === k ? (k === 'short' ? 'red' : 'lime') : ''}`} onClick={() => (haptic.tap(), setSide(k))}>
            {k === 'all' ? t.sponsor.edgeAllSides : k === 'long' ? `▲ ${t.common.long}` : `▼ ${t.common.short}`} ({edges.filter((e) => byId.has(e.assetId) && (k === 'all' || e.bestSide === k)).length})
          </button>
        ))}
      </div>
      {shown.map((e, i) => {
        const a = byId.get(e.assetId)!;
        const short = e.bestSide === 'short';
        const inLeague = e.coachesRight + e.coachesWrong;
        return (
          <div className="edge" key={e.assetId}>
            <span className="rank">{i + 1}</span>
            <img src={a.image} alt="" />
            <span style={{ minWidth: 0 }}>
              <span className="row" style={{ gap: 6 }}>
                <b style={{ color: 'var(--ice)' }}>{a.symbol}</b>
                <SideTag short={short} />
                <b className={`mono ${e.bestReturn >= 0 ? 'up' : 'down'}`}>{fmtPct(e.bestReturn, 1)}</b>
              </span>
              <div className="cbar">
                <motion.div
                  style={{ background: short ? 'var(--red)' : 'var(--lime)' }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(Math.max(e.bestReturn, 0) / max) * 100}%` }}
                  transition={{ delay: Math.min(i, 12) * 0.04, type: 'spring', stiffness: 90, damping: 16 }}
                />
              </div>
              <span className="small muted">
                {t.sponsor.edgeDays(e.bestDays, e.days)} · {inLeague ? t.sponsor.edgeLeague(e.coachesRight, e.coachesWrong) : t.sponsor.edgeNobody}
                {inLeague > 0 && (
                  <>
                    {' '}· {e.leagueContribution >= 0 ? t.sponsor.edgeGained : t.sponsor.edgeLost}{' '}
                    <span className={e.leagueContribution >= 0 ? 'up' : 'down'}>{fmtPct(e.leagueContribution, 1)}</span>
                  </>
                )}
              </span>
            </span>
          </div>
        );
      })}
      {rows.length > 10 && (
        <button className="chip" style={{ alignSelf: 'center' }} onClick={() => setAll((v) => !v)}>
          {all ? t.sponsor.edgeLess : t.sponsor.edgeAll(rows.length)}
        </button>
      )}
    </div>
  );
}

function PatternsCard({ dossiers, season, edges }: { dossiers: Record<string, Dossier>; season: SeasonData; edges: AssetEdge[] }) {
  const { t, club } = useI18n();
  const { byId } = useGame();
  const ids = Object.keys(season.lineups).filter((id) => leagueOf(id) === 1 && dossiers[id]);
  const ranked = [...ids].sort((a, b) => dossiers[b]!.consistency - dossiers[a]!.consistency);
  // Só entra quem teve consistência acima de zero: ganhou em média, não apenas "oscilou menos".
  const top = ranked.filter((id) => dossiers[id]!.consistency > 0).slice(0, 5);
  const N = top.length;
  const rest = ranked.filter((id) => !top.includes(id));
  const topL = top.map((id) => season.lineups[id]!);
  const restL = rest.map((id) => season.lineups[id]!);
  const pats = pickPatterns(topL, restL).filter((p) => byId.has(p.assetId)).slice(0, 8);
  const edgeOf = new Map(edges.map((e) => [e.assetId, e]));
  const avg = (xs: string[], f: (d: Dossier) => number) => (xs.length ? xs.reduce((s, id) => s + f(dossiers[id]!), 0) / xs.length : 0);
  const cmp = [
    { label: t.sponsor.patReturn, a: fmtPct(avg(top, (d) => d.totalReturn), 1), b: fmtPct(avg(rest, (d) => d.totalReturn), 1) },
    { label: t.sponsor.patDrawdown, a: fmtPct(avg(top, (d) => d.maxDrawdown), 1), b: fmtPct(avg(rest, (d) => d.maxDrawdown), 1) },
    { label: t.sponsor.patShort, a: `${Math.round(shortShare(topL) * 100)}%`, b: `${Math.round(shortShare(restL) * 100)}%` },
  ];
  const warning = (
    <div className="tip">
      <span>⚠️</span>
      <span>{t.sponsor.patWarning(season.returns.length)}</span>
    </div>
  );
  if (!N)
    return (
      <div className="stack" style={{ gap: 14 }}>
        <p className="small muted" style={{ margin: 0 }}>{t.sponsor.patNone}</p>
        {warning}
      </div>
    );
  return (
    <div className="stack" style={{ gap: 14 }}>
      {N < 5 && <p className="small muted" style={{ margin: 0 }}>{t.sponsor.patFew(N)}</p>}
      <div className="stack" style={{ gap: 5 }}>
        {top.map((id, i) => {
          const d = dossiers[id]!;
          return (
            <div key={id} className="row between small" style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,.04)' }}>
              <span className="row" style={{ gap: 8, minWidth: 0 }}>
                <span className="muted">{i + 1}</span>
                <Crest club={id} size={24} />
                <b style={{ color: 'var(--ice)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{club(id)}</b>
              </span>
              <span className="mono" style={{ whiteSpace: 'nowrap' }}>
                {d.consistency.toFixed(2)} · {d.positiveDays}/{d.days} · <span className={d.totalReturn >= 0 ? 'up' : 'down'}>{fmtPct(d.totalReturn, 1)}</span>
              </span>
            </div>
          );
        })}
      </div>

      <div>
        <div className="eyebrow">{t.sponsor.patCompare(N)}</div>
        <div className="stack mt8" style={{ gap: 4 }}>
          <div className="row between small muted">
            <span />
            <span className="row" style={{ gap: 18 }}>
              <span>{t.sponsor.patTop(N)}</span>
              <span>{t.sponsor.patRest}</span>
            </span>
          </div>
          {cmp.map((r) => (
            <div key={r.label} className="row between small">
              <span>{r.label}</span>
              <span className="row mono" style={{ gap: 18 }}>
                <b style={{ color: 'var(--ice)', minWidth: 70, textAlign: 'right' }}>{r.a}</b>
                <span style={{ minWidth: 70, textAlign: 'right' }}>{r.b}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="eyebrow">{t.sponsor.patPicks}</div>
        <p className="small muted" style={{ margin: '4px 0 8px' }}>{t.sponsor.patPicksText}</p>
        {pats.length === 0 && <span className="small muted">—</span>}
        <div className="stack" style={{ gap: 6 }}>
          {pats.map((p) => {
            const a = byId.get(p.assetId)!;
            const e = edgeOf.get(p.assetId);
            const res = e ? (p.side === 'long' ? e.longReturn : e.shortReturn) : undefined;
            return (
              <div key={p.assetId + p.side} className="edge">
                <span />
                <img src={a.image} alt="" />
                <span style={{ minWidth: 0 }}>
                  <span className="row" style={{ gap: 6 }}>
                    <b style={{ color: 'var(--ice)' }}>{a.symbol}</b>
                    <SideTag short={p.side === 'short'} />
                    {res !== undefined && <b className={`mono ${res >= 0 ? 'up' : 'down'}`}>{fmtPct(res, 1)}</b>}
                  </span>
                  <span className="small muted">{t.sponsor.patShare(p.topCount, N, Math.round(p.restShare * 100))}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {warning}
    </div>
  );
}

function LeagueTab({
  today,
  cats,
  sponsor,
  season,
  dossiers,
}: {
  today: Record<string, Lineup>;
  cats: Map<string, Category> | null;
  sponsor: ReturnType<typeof useContracts>;
  season: SeasonData;
  dossiers: Record<string, Dossier>;
}) {
  const { t, lang } = useI18n();
  const { byId, notify } = useGame();
  const edges = useMemo(
    () => assetEdges(season.returns, Object.entries(season.lineups).filter(([id]) => leagueOf(id) === 1).map(([, l]) => l)),
    [season],
  );
  const best = edges.find((e) => byId.has(e.assetId));
  const league = useMemo(() => Object.entries(today).filter(([id]) => leagueOf(id) === 1).map(([, l]) => l), [today]);
  const board = useMemo(() => consensus(league, byId), [league, byId]);
  const max = Math.max(...board.longs.map((r) => r.score), ...board.shorts.map((r) => r.score), 1e-4);

  // Posição líquida da liga por tipo de cripto: + comprada, − vendida.
  const net = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of league)
      for (const p of l.picks) {
        const k = cats?.get(p.assetId) ?? 'other';
        m.set(k, (m.get(k) ?? 0) + p.weight * (sideOf(p) === 'short' ? -1 : 1));
      }
    return [...m.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }, [league, cats]);
  const netMax = Math.max(...net.map(([, v]) => Math.abs(v)), 1e-4);
  const dayLabel = new Date().toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' });

  return (
    <div className="stack">
      <div className={`tier ${sponsor.contracts.league ? '' : 'hot'}`}>
        <div className="row between">
          <b style={{ color: 'var(--ice)', fontSize: 16 }}>🏟️ {t.sponsor.leagueTitle}</b>
          <span className="price-tag">
            {usd(LEAGUE_PRICE)} <span className="small muted">{t.sponsor.perSeason}</span>
          </span>
        </div>
        <p className="small muted" style={{ margin: '6px 0 10px' }}>{t.sponsor.leagueText}</p>
        {sponsor.contracts.league ? (
          <span className="chip lime">{t.sponsor.contracted}</span>
        ) : (
          <button
            className="btn primary sm"
            onClick={() => {
              haptic.goal();
              ping(1100);
              sponsor.signLeague();
              notify(t.sponsor.signedLeague);
            }}
          >
            {t.sponsor.sign(usd(LEAGUE_PRICE))}
          </button>
        )}
      </div>

      <div className="card glow">
        <div className="row between">
          <h3>{t.sponsor.edgeTitle}</h3>
          <span className="chip gold">{t.sponsor.edgeRounds(season.returns.length)}</span>
        </div>
        <p className="small muted" style={{ margin: '6px 0 14px' }}>{t.sponsor.edgeText}</p>
        {sponsor.contracts.league ? (
          <>
            {best && (
              <div className="tip" style={{ marginBottom: 12 }}>
                <span>💡</span>
                <span>{t.sponsor.edgeHeadline(byId.get(best.assetId)!.symbol, best.bestSide === 'short', fmtPct(best.bestReturn, 1))}</span>
              </div>
            )}
            <EdgeList edges={edges} />
          </>
        ) : (
          <Locked
            title={t.sponsor.locked}
            text={t.sponsor.leagueText}
            cta={t.sponsor.sign(usd(LEAGUE_PRICE))}
            onSign={() => {
              haptic.goal();
              sponsor.signLeague();
              notify(t.sponsor.signedLeague);
            }}
          />
        )}
      </div>

      <div className="card glow">
        <div className="row between">
          <h3>{t.sponsor.patTitle}</h3>
          <span className="chip gold">{t.sponsor.edgeRounds(season.returns.length)}</span>
        </div>
        <p className="small muted" style={{ margin: '6px 0 14px' }}>{t.sponsor.patText}</p>
        {sponsor.contracts.league ? (
          <PatternsCard dossiers={dossiers} season={season} edges={edges} />
        ) : (
          <Locked
            title={t.sponsor.locked}
            text={t.sponsor.leagueText}
            cta={t.sponsor.sign(usd(LEAGUE_PRICE))}
            onSign={() => {
              haptic.goal();
              sponsor.signLeague();
              notify(t.sponsor.signedLeague);
            }}
          />
        )}
      </div>

      <div className="card glow">
        <div className="row between">
          <h3>{t.sponsor.consensusTitle}</h3>
          <span className="chip gold">{t.sponsor.dayLabel(dayLabel)}</span>
        </div>
        <p className="small muted" style={{ margin: '6px 0 14px' }}>{t.sponsor.consensusText(league.length)}</p>
        {sponsor.contracts.league ? (
          <div className="stack" style={{ gap: 18 }}>
            <ConsensusList title={`▲ ${t.sponsor.longs}`} rows={board.longs} color="var(--lime)" max={max} />
            <ConsensusList title={`▼ ${t.sponsor.shorts}`} rows={board.shorts} color="var(--red)" max={max} />
            <div>
              <div className="eyebrow">{t.sponsor.byCategory}</div>
              <div className="stack mt8" style={{ gap: 6 }}>
                {net.map(([k, v], i) => (
                  <div className="diverge" key={k}>
                    <span>{t.categories[k] ?? k}</span>
                    <div className="neg">
                      {v < 0 && <motion.div initial={{ width: 0 }} animate={{ width: `${(-v / netMax) * 100}%` }} transition={{ delay: i * 0.04 }} />}
                    </div>
                    <div className="pos">
                      {v > 0 && <motion.div initial={{ width: 0 }} animate={{ width: `${(v / netMax) * 100}%` }} transition={{ delay: i * 0.04 }} />}
                    </div>
                    <span className={`mono small ${v >= 0 ? 'up' : 'down'}`} style={{ textAlign: 'right' }}>
                      {v >= 0 ? t.sponsor.netLong : t.sponsor.netShort}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <Locked
            title={t.sponsor.locked}
            text={t.sponsor.leagueText}
            cta={t.sponsor.sign(usd(LEAGUE_PRICE))}
            onSign={() => {
              haptic.goal();
              sponsor.signLeague();
              notify(t.sponsor.signedLeague);
            }}
          />
        )}
      </div>
      <CgCredit />
    </div>
  );
}

// ------------------------------------------------------------------ aba Copa do Dia

/** Retornos das 3 janelas de 8h das últimas 24h (velas de 5 min da CoinGecko). */
async function lastDayWindows(ids: string[]): Promise<Returns[]> {
  const series = await pool(ids, 8, async (id) => [id, await intradaySeries(id)] as const);
  const end = Math.max(...series.map(([, s]) => s.at(-1)?.[0] ?? 0));
  const h = 3600_000;
  const bounds = [end - 24 * h, end - 16 * h, end - 8 * h, end];
  const priceAt = (s: [number, number][], t: number) => {
    let p = s[0]?.[1] ?? NaN;
    for (const [ts, v] of s) {
      if (ts > t) break;
      p = v;
    }
    return p;
  };
  return [0, 1, 2].map((k) => {
    const r: Returns = {};
    for (const [id, s] of series) {
      const a = priceAt(s, bounds[k]!);
      const b = priceAt(s, bounds[k + 1]!);
      r[id] = a > 0 && b > 0 ? b / a - 1 : 0;
    }
    return r;
  });
}

function TieRow({ tie, show }: { tie: CupTie; show: boolean }) {
  const { t, club } = useI18n();
  const aWin = tie.winner === tie.a;
  return (
    <motion.div className="tie" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <span className={`side a ${show ? (aWin ? 'win' : 'lose') : ''}`}>
        <Crest club={tie.a} size={24} />
        <span>{club(tie.a)}</span>
      </span>
      <span className="score">{show ? `${tie.aGoals} × ${tie.bGoals}` : '· × ·'}</span>
      <span className={`side b ${show ? (aWin ? 'lose' : 'win') : ''}`}>
        <span>{club(tie.b)}</span>
        <Crest club={tie.b} size={24} />
      </span>
      {show && (
        <span className="small muted mono" style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
          <span className={tie.aRet >= 0 ? 'up' : 'down'}>{fmtPct(tie.aRet)}</span> · <span className={tie.bRet >= 0 ? 'up' : 'down'}>{fmtPct(tie.bRet)}</span>
          {tie.penalties && <> · 🎯 {t.sponsor.penalties}</>}
        </span>
      )}
    </motion.div>
  );
}

function CupTab({ dossiers, today }: { dossiers: Record<string, Dossier>; today: Record<string, Lineup> }) {
  const { t, club } = useI18n();
  const [invited, setInvited] = useState<string[]>([]);
  const [pot, setPot] = useState(POTS[1]!);
  const [phase, setPhase] = useState<'setup' | 'loading' | 'done'>('setup');
  const [result, setResult] = useState<DayCupResult | null>(null);
  const [stage, setStage] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const ranked = useMemo(() => ALL_COACHES.filter((id) => dossiers[id] && today[id]).sort((a, b) => dossiers[b]!.totalReturn - dossiers[a]!.totalReturn), [dossiers, today]);

  const toggle = (id: string) => {
    haptic.tap();
    setInvited((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < DAY_CUP.size ? [...s, id] : s));
  };

  const play = async () => {
    setErr(null);
    setPhase('loading');
    try {
      const seeds = ranked.filter((id) => invited.includes(id)).map((id) => today[id]!);
      const ids = [...new Set(seeds.flatMap((l) => l.picks.map((p) => p.assetId)))];
      const windows = await lastDayWindows(ids);
      const r = dayCup(seeds, windows);
      setResult(r);
      setStage(0);
      setPhase('done');
      whistle();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase('setup');
    }
  };

  // Revela uma fase por vez: quartas, semis, final.
  useEffect(() => {
    if (phase !== 'done' || stage >= 3) return;
    const id = setTimeout(() => {
      setStage((s) => s + 1);
      if (stage === 2) {
        whistle(true);
        championship();
        haptic.goal();
      } else ping(900 + stage * 200);
    }, 1400);
    return () => clearTimeout(id);
  }, [phase, stage]);

  if (phase === 'loading')
    return (
      <div className="card center">
        <motion.div style={{ fontSize: 48 }} animate={{ y: [0, -18, 0] }} transition={{ repeat: Infinity, duration: 0.9 }}>🏆</motion.div>
        <h3 className="mt8">{t.sponsor.loadingCup}</h3>
      </div>
    );

  if (phase === 'done' && result) {
    const prizes = dayCupPrizes(pot * 100, result);
    const stages: CupStage[] = ['qf', 'sf', 'final'];
    return (
      <div className="stack">
        <CgCredit className="" />
        <div className="card bracket">
          {stages.map((st, i) =>
            stage >= i ? (
              <div className="stage" key={st}>
                <div className="eyebrow">{t.sponsor.stages[st]}</div>
                {result.stages[st].map((tie) => (
                  <TieRow key={tie.a + tie.b} tie={tie} show={stage > i} />
                ))}
              </div>
            ) : null,
          )}
        </div>
        <AnimatePresence>
          {stage >= 3 && (
            <motion.div className="card gold-glow center" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }}>
              <div style={{ fontSize: 56 }}>🏆</div>
              <div className="eyebrow gold">{t.sponsor.champion}</div>
              <div className="row mt8" style={{ justifyContent: 'center', gap: 10 }}>
                <Crest club={result.champion} size={40} />
                <h2>{club(result.champion)}</h2>
              </div>
              <div className="eyebrow mt16">{t.sponsor.prizes}</div>
              <div className="stack mt8" style={{ gap: 4 }}>
                {Object.entries(prizes)
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, cents], i) => (
                    <div key={id} className="row between small" style={{ padding: '4px 8px' }}>
                      <span className="row" style={{ gap: 6 }}>
                        <span>{['🥇', '🥈', '🥉', '🥉'][i]}</span>
                        <span style={{ color: 'var(--ice)' }}>{club(id)}</span>
                        <LeagueTag id={id} />
                      </span>
                      <b className="mono gold">{usd(cents / 100)}</b>
                    </div>
                  ))}
              </div>
              <p className="sim-seal small mt12" style={{ textAlign: 'left' }}>🔬 {t.common.simPrize}</p>
              <button className="btn ghost block mt16" onClick={() => (setPhase('setup'), setResult(null))}>{t.sponsor.newCup}</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card gold-glow">
        <div className="row between">
          <h3>⚡ {t.sponsor.cupTitle}</h3>
          <span className="chip gold">{t.sponsor.inviteCount(invited.length, DAY_CUP.size)}</span>
        </div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t.sponsor.cupText}</p>
      </div>

      <div className="card">
        <div className="row between">
          <div className="eyebrow">{t.sponsor.invite}</div>
          <span className="row" style={{ gap: 6 }}>
            <button className="chip lime" onClick={() => (haptic.tap(), setInvited(ranked.slice(0, DAY_CUP.size)))}>{t.sponsor.autoInvite}</button>
            {invited.length > 0 && <button className="chip" onClick={() => setInvited([])}>{t.sponsor.clear}</button>}
          </span>
        </div>
        <div className="stack mt12" style={{ gap: 5 }}>
          {ranked.map((id) => {
            const on = invited.includes(id);
            const d = dossiers[id]!;
            return (
              <button key={id} className={`invite ${on ? 'on' : ''}`} onClick={() => toggle(id)}>
                <span className="box">{on ? '✓' : ''}</span>
                <Crest club={id} size={28} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', color: 'var(--ice)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{club(id)}</span>
                  <LeagueTag id={id} />
                </span>
                <span className={`mono small ${d.totalReturn >= 0 ? 'up' : 'down'}`}>{fmtPct(d.totalReturn)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="eyebrow">{t.sponsor.pot}</div>
        <div className="row mt8" style={{ gap: 6 }}>
          {POTS.map((p) => (
            <button key={p} className={`chip ${pot === p ? 'gold' : ''}`} style={{ padding: '6px 14px', fontSize: 14 }} onClick={() => setPot(p)}>
              {usd(p)}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '8px 0 0' }}>{t.sponsor.split}</p>
      </div>

      {err && <div className="card" style={{ borderColor: 'var(--red)' }}>⚠️ {err}</div>}
      <button className="btn primary block" disabled={invited.length !== DAY_CUP.size} onClick={play}>{t.sponsor.play}</button>
      <p className="small muted center" style={{ margin: 0 }}>{t.sponsor.playHint}</p>
    </div>
  );
}

// ------------------------------------------------------------------ tela

export default function Sponsor() {
  const { loading } = useGame();
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('coaches');
  const [open, setOpen] = useState<string | null>(null);
  const sponsor = useContracts();
  const { season, progress, err } = useSeasonHistory();
  const cats = useCategoryMap();
  const today = useTodayLineups();

  const dossiers = useMemo(() => {
    if (!season) return {} as Record<string, Dossier>;
    const group = (id: string) => cats?.get(id) ?? 'other';
    return Object.fromEntries(Object.entries(season.lineups).map(([id, l]) => [id, coachDossier(l, season.returns, group)]));
  }, [season, cats]);
  const points = useMemo(
    () => (season ? Object.fromEntries(season.rounds.at(-1)!.table.map((r) => [r.clubId, r.points])) : {}) as Record<string, number>,
    [season],
  );

  if (loading || !Object.keys(today).length) return <div className="skeleton mt16" style={{ height: 300 }} />;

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

        <motion.div variants={rise} className="tabs three">
          {(['coaches', 'league', 'cup'] as const).map((k) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => (haptic.tap(), setTab(k))}>
              {t.sponsor.tabs[k]}
            </button>
          ))}
        </motion.div>

        {!season ? (
          <div className="card center">
            {err ? (
              <span>⚠️ {err}</span>
            ) : (
              <>
                <motion.div style={{ fontSize: 44 }} animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 1.6 }}>📊</motion.div>
                <h3 className="mt8">{t.sponsor.buildTitle}</h3>
                <p className="small muted">{t.sponsor.buildText(progress[0], progress[1])}</p>
                <div className="progress mt8">
                  <motion.div animate={{ width: `${progress[1] ? (progress[0] / progress[1]) * 100 : 5}%` }} />
                </div>
              </>
            )}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              {tab === 'coaches' && <CoachesTab dossiers={dossiers} points={points} sponsor={sponsor} onOpen={setOpen} />}
              {tab === 'league' && <LeagueTab today={today} cats={cats} sponsor={sponsor} season={season} dossiers={dossiers} />}
              {tab === 'cup' && <CupTab dossiers={dossiers} today={today} />}
            </motion.div>
          </AnimatePresence>
        )}

        <motion.div variants={rise} className="tip">
          <span>⛓️</span>
          <span>{t.sponsor.prototype}</span>
        </motion.div>
      </div>

      <DossierSheet clubId={open} onClose={() => setOpen(null)} dossiers={dossiers} today={today} cats={cats} points={points} sponsor={sponsor} />
    </motion.div>
  );
}
