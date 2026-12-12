import { WalletBalance } from '../components/Balance';
import { DepositCard } from '../components/Sims';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, type Transaction, type Keypair } from '@solana/web3.js';
import { DIVISIONS, zoneOf, type SeasonRound } from '@engine';
import { useGame } from '../lib/store';
import { buildSeason, NotEnoughDays, type SeasonData } from '../lib/season';
import { addressOfClub, claimLeague, closeLeague, leagueState, playerClubId, releaseLeague, type LeagueResult, type SharedLeague } from '../lib/league';
import { useProfile } from '../lib/profile';
import { clubColor, CLUB_IDS, fmtPct, setClubName, USER_CLUB } from '../lib/squad';
import { useI18n } from '../lib/i18n';
import { MWA_NAME } from '../lib/mwa';
import { demoVaultLocked, divisionPda, explorer, loadDemoVault, playerPda, runSeasonSettlement, saveDemoVault, sendViaWallet, sol, sponsorPayer, usdLamports, type Payer, type SettlementResult, type SettlementStep } from '../lib/solana';
import { CgCredit, CountUp, Scoreboard } from '../components/ui';
import { championship, crowd, goalBurst, haptic, ping, whistle } from '../lib/fx';

type Phase = 'intro' | 'loading' | 'playing' | 'final';

const SEASON_MS = 15_000;

/** Liga compartilhada que esta Demo está fechando: cofre, outros jogadores reais (com depósito on-chain). */
interface SharedRun {
  league: SharedLeague;
  leagueId: bigint;
  principal: bigint;
  members: PublicKey[];
}

/** Situação da liga do jogador antes de começar: aberta, sendo fechada por outro, ou já fechada. */
function useLeagueInfo() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const profile = useProfile();
  const [info, setInfo] = useState<{ mine: SharedLeague | null; last: SharedLeague | null; usd: number | null; loaded: boolean }>({ mine: null, last: null, usd: null, loaded: false });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!publicKey || !profile.signedIn) return setInfo({ mine: null, last: null, usd: null, loaded: false });
    let alive = true;
    const v = loadDemoVault(publicKey);
    Promise.all([leagueState(publicKey.toBase58()), v ? demoVaultLocked(connection, publicKey, v) : Promise.resolve(false)])
      .then(([st, locked]) => {
        if (!alive) return;
        for (const l of [st.mine, st.last]) l?.members.forEach((m) => m.team && setClubName(playerClubId(m.address), m.team));
        setInfo({ mine: locked && st.mine?.id === v?.leagueId ? st.mine : null, last: st.last, usd: locked && v ? v.usd : null, loaded: true });
      })
      .catch(() => alive && setInfo((i) => ({ ...i, loaded: true })));
    return () => {
      alive = false;
    };
  }, [publicKey, profile.signedIn, connection, tick]);
  return { ...info, refresh: () => setTick((x) => x + 1) };
}

function useWalletPayer(): Payer | null {
  const { publicKey, sendTransaction, wallet } = useWallet();
  return useMemo(() => {
    if (!publicKey) return null;
    return {
      publicKey,
      label: wallet?.adapter.name ?? 'Wallet',
      send: (conn, tx: Transaction, extra: Keypair[]) => sendViaWallet(conn, sendTransaction, publicKey, tx, extra, wallet?.adapter.name === MWA_NAME),
    } satisfies Payer;
  }, [publicKey, sendTransaction, wallet]);
}

export default function Demo() {
  const { assets, lineup, loading, setLastSeason } = useGame();
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>('intro');
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [season, setSeason] = useState<SeasonData | null>(null);
  const [round, setRound] = useState(0);
  const [offset, setOffset] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const profile = useProfile();
  const info = useLeagueInfo();
  const [shared, setShared] = useState<SharedRun | null>(null);

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  const start = async (off = offset) => {
    // Logado, só joga quem depositou: a Demo é o que fecha a liga e libera o depósito.
    // Sem login, joga a temporada simulada; a liquidação na Solana fica travada no fim.
    if (!lineup || !assets.length || (profile.signedIn && info.usd == null)) return;
    setErr(null);
    setPhase('loading');
    setProgress([0, 0]);
    let claimed: SharedLeague | null = null;
    try {
      // Liga compartilhada: quem roda a Demo primeiro trava e fecha a liga para todos.
      let members: { id: string; lineup: SeasonData['lineups'][string] | null }[] = [];
      let run: SharedRun | null = null;
      if (info.mine && info.usd && profile.auth && publicKey) {
        const r = await claimLeague(profile.auth, info.mine.id);
        if (!r.ok) {
          info.refresh();
          throw new Error(r.league.status === 'closed' ? t.demo.leagueClosed : t.demo.leagueBusy(r.league.closer?.team ?? '—'));
        }
        claimed = r.league;
        const division = divisionPda(BigInt(r.league.id));
        const others = r.league.members.filter((m) => m.address !== publicKey.toBase58());
        // Só entra quem tem o depósito on-chain neste cofre.
        const accs = await connection.getMultipleAccountsInfo(others.map((m) => playerPda(division, new PublicKey(m.address))), 'confirmed');
        const live = others.filter((_, i) => !!accs[i]);
        live.forEach((m) => setClubName(playerClubId(m.address), m.team ?? `${m.address.slice(0, 4)}…`));
        members = live.map((m) => ({ id: playerClubId(m.address), lineup: m.lineup ?? null }));
        run = { league: r.league, leagueId: BigInt(r.league.id), principal: BigInt(usdLamports(info.usd)), members: live.map((m) => new PublicKey(m.address)) };
      }
      setShared(run);
      const s = await buildSeason(assets, lineup, off, (d, n) => setProgress([d, n]), members);
      setSeason(s);
      setLastSeason(s);
      setRound(0);
      setPhase('playing');
      whistle();
      haptic.tap();
      let r = 0;
      timer.current = window.setInterval(() => {
        r++;
        setRound(r);
        if (r >= s.rounds.length) {
          clearInterval(timer.current!);
          timer.current = null;
          setTimeout(() => {
            whistle(true);
            setPhase('final');
          }, 700);
        }
      }, SEASON_MS / s.rounds.length);
    } catch (e) {
      if (claimed && profile.auth) await releaseLeague(profile.auth, claimed.id).catch(() => {});
      setErr(e instanceof NotEnoughDays ? t.demo.notEnoughDays(e.have, e.need) : e instanceof Error ? e.message : String(e));
      setPhase('intro');
    }
  };

  // Efeitos por rodada: gol do usuário = vibração + confete pequeno.
  const current = season && round > 0 ? season.rounds[round - 1] : null;
  const myMatch = current?.matches.find((m) => m.home === USER_CLUB || m.away === USER_CLUB);
  useEffect(() => {
    if (!myMatch) return;
    const mine = myMatch.home === USER_CLUB ? myMatch.result.homeGoals : myMatch.result.awayGoals;
    const theirs = myMatch.home === USER_CLUB ? myMatch.result.awayGoals : myMatch.result.homeGoals;
    if (mine > theirs) {
      haptic.goal();
      setFlash(mine - theirs >= 2 ? t.demo.rout : t.demo.win);
      if (mine - theirs >= 2) goalBurst(0.5, 0.25);
    } else if (mine === theirs) setFlash(null);
    else {
      haptic.bad();
      setFlash(null);
    }
    const tm = setTimeout(() => setFlash(null), 300);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myMatch]);

  if (loading || !lineup) return <div className="skeleton mt16" style={{ height: 300 }} />;

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow lime">{t.demo.eyebrow}</div>
          <h2 className="mt8">{t.demo.title}</h2>
        </div>
        <span className="chip lime"><span className="dot" /> {t.home.divisionName('D')}</span>
      </div>

      <AnimatePresence mode="wait">
        {phase === 'intro' && (
          <motion.div key="intro" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="stack mt16">
            <div className="card glow">
              <div className="row" style={{ gap: 14 }}>
                <motion.div style={{ fontSize: 54 }} animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 2.4 }}>⏱️</motion.div>
                <div>
                  <h3>{t.demo.introTitle}</h3>
                  <p className="muted small" style={{ margin: '4px 0 0' }}>
                    {t.demo.introText}
                  </p>
                </div>
              </div>
              <ol className="small muted" style={{ margin: '14px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
                <li>{t.demo.step1}</li>
                <li>{t.demo.step2}</li>
                <li>{t.demo.step3}</li>
              </ol>
            </div>
            <LeagueStatus mine={info.mine} last={info.last} me={publicKey?.toBase58() ?? null} />
            {err && <div className="card" style={{ borderColor: 'var(--red)' }}>⚠️ {err}</div>}
            {!profile.signedIn && <p className="sim-seal small">🔒 {t.demo.guestNote}</p>}
            {profile.signedIn && info.loaded && info.usd == null ? (
              <div className="stack">
                <p className="small muted" style={{ margin: 0 }}>{t.demo.needDeposit}</p>
                <DepositCard autoOpen onDeposited={info.refresh} />
              </div>
            ) : (
              <button className="btn primary block" onClick={() => start()} disabled={(profile.signedIn && !info.loaded) || (!!info.mine && info.mine.status === 'closing' && info.mine.closer?.address !== publicKey?.toBase58())}>
                {info.mine ? t.demo.kickoffShared(info.mine.members.length) : t.demo.kickoff}
              </button>
            )}
          </motion.div>
        )}

        {phase === 'loading' && (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="card mt16 center">
            <motion.div style={{ fontSize: 56 }} animate={{ y: [0, -24, 0] }} transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}>⚽</motion.div>
            <h3 className="mt8">{t.demo.loadingTitle}</h3>
            <p className="muted small">
              {t.demo.loadingText(progress[0], progress[1])}
            </p>
            <div className="progress mt12">
              <motion.div animate={{ width: `${progress[1] ? (progress[0] / progress[1]) * 100 : 5}%` }} />
            </div>
          </motion.div>
        )}

        {(phase === 'playing' || phase === 'final') && season && (
          <motion.div key="play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="stack mt16">
            <SeasonHeader season={season} round={round} />
            {myMatch && (
              <Scoreboard
                home={myMatch.home}
                away={myMatch.away}
                homeGoals={myMatch.result.homeGoals}
                awayGoals={myMatch.result.awayGoals}
                flash={flash}
                top={
                  <>
                    <span className="clock">R{String(round).padStart(2, '0')}</span>
                    <span className="chip" style={{ marginLeft: 6 }}>{myMatch.home === USER_CLUB ? t.demo.home : t.demo.away}</span>
                  </>
                }
                bottom={
                  <div className="row between small mono">
                    <span className={myMatch.result.home.ret >= 0 ? 'up' : 'down'}>{fmtPct(myMatch.result.home.ret)}</span>
                    <span className="muted">
                      {myMatch.result.mirror ? t.demo.mirror : myMatch.result.counterAttack ? t.demo.counter : t.demo.weighted}
                    </span>
                    <span className={myMatch.result.away.ret >= 0 ? 'up' : 'down'}>{fmtPct(myMatch.result.away.ret)}</span>
                  </div>
                }
              />
            )}
            {phase === 'final' && <FinalReveal season={season} shared={shared} onClosed={info.refresh} />}
            <LeagueTable rows={current?.table ?? season.rounds[0]!.table} />
            {current && phase === 'playing' && <RoundResults round={current} />}
            {phase === 'final' && (
              <div className="row">
                <button
                  className="btn ghost block"
                  onClick={() => {
                    const o = (offset + 7) % 45;
                    setOffset(o);
                    // O depósito já foi liberado: volta à abertura, que pede um novo depósito.
                    info.refresh();
                    setPhase('intro');
                  }}
                >
                  {t.demo.again((offset + 7) % 45)}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SeasonHeader({ season, round }: { season: SeasonData; round: number }) {
  const { t, lang } = useI18n();
  const total = season.rounds.length;
  const turno = round <= total / 2 ? t.demo.firstLeg : t.demo.secondLeg;
  const fmt = (d: Date) => d.toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row between small">
        <span>
          <b className="mono" style={{ color: 'var(--ice)', fontSize: 15 }}>{t.demo.round(Math.max(1, round), total)}</b> <span className="muted">· {turno}</span>
        </span>
        <span className="muted mono">{fmt(season.from)} → {fmt(season.to)}</span>
      </div>
      <div className="progress mt8">
        <motion.div animate={{ width: `${(round / total) * 100}%` }} transition={{ ease: 'linear', duration: 0.3 }} />
      </div>
      <div className="small muted mt8">{t.demo.meta(season.assets)}</div>
      <CgCredit />
    </div>
  );
}

function LeagueTable({ rows }: { rows: SeasonRound['table'] }) {
  const { t, club } = useI18n();
  return (
    <div className="card" style={{ padding: 10 }}>
      <div className="table">
        <div className="tr head">
          <span>#</span>
          <span>{t.demo.tableClub}</span>
          <span className="n">{t.demo.tableW}</span>
          <span className="n">{t.demo.tableD}</span>
          <span className="n">{t.demo.tableL}</span>
          <span className="pts">{t.demo.tablePts}</span>
        </div>
        {rows.map((r, i) => {
          const zone = zoneOf(i + 1, rows.length);
          return (
            <motion.div
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              key={r.clubId}
              className={`tr ${r.clubId === USER_CLUB ? 'me' : ''} ${zone === 'promotion' ? 'promo' : zone === 'relegation' ? 'releg' : ''}`}
            >
              <span className="pos">{i + 1}</span>
              <span className="club">
                <i style={{ background: clubColor(r.clubId) }} />
                {club(r.clubId)}
              </span>
              <span className="n">{r.wins}</span>
              <span className="n muted">{r.draws}</span>
              <span className="n muted">{r.losses}</span>
              <span className="pts">{r.points}</span>
            </motion.div>
          );
        })}
      </div>
      <div className="row small mt8" style={{ gap: 14 }}>
        <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--lime)' }} /> {t.demo.legendPromo}</span>
        <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--red)' }} /> {t.demo.legendReleg}</span>
      </div>
    </div>
  );
}

function RoundResults({ round }: { round: SeasonRound }) {
  const { t, club } = useI18n();
  const short = (id: string) => club(id).split(' ').slice(-1)[0];
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="eyebrow">{t.demo.otherGames}</div>
      <div className="results mt8">
        {round.matches
          .filter((m) => m.home !== USER_CLUB && m.away !== USER_CLUB)
          .map((m) => (
            <div className="res" key={m.home}>
              <span>{short(m.home)}</span>
              <b>{m.result.homeGoals}×{m.result.awayGoals}</b>
              <span>{short(m.away)}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

function FinalReveal({ season, shared, onClosed }: { season: SeasonData; shared: SharedRun | null; onClosed: () => void }) {
  const { t } = useI18n();
  const table = season.rounds.at(-1)!.table;
  const rank = table.findIndex((r) => r.clubId === USER_CLUB) + 1;
  const me = table[rank - 1]!;
  const zone = zoneOf(rank, table.length);
  // O pódio (e o prêmio) sai do mata-mata do G-4; acesso e rebaixamento, da tabela.
  const podium = season.playoff.podium.indexOf(USER_CLUB) + 1;
  useEffect(() => {
    if (podium || zone === 'promotion') {
      championship();
      crowd(1.2);
      haptic.goal();
    } else {
      ping(520);
    }
  }, [zone, podium]);
  const title =
    podium === 1 ? t.demo.champion : podium === 2 ? t.demo.runnerUp : podium === 3 ? t.demo.third : zone === 'promotion' ? t.demo.promoted(rank) : zone === 'relegation' ? t.demo.relegated(rank) : t.demo.place(rank);
  const gold = podium > 0 || zone === 'promotion';
  return (
    <>
      <motion.div
        className={`card ${gold ? 'gold-glow' : 'glow'} center`}
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      >
        <motion.div style={{ fontSize: 64 }} animate={{ rotate: [0, -10, 10, 0], scale: [1, 1.1, 1] }} transition={{ duration: 1.2, repeat: 2 }}>
          {podium === 1 ? '🏆' : podium === 2 ? '🥈' : podium === 3 ? '🥉' : zone === 'promotion' ? '🥇' : zone === 'relegation' ? '🛟' : '⚽'}
        </motion.div>
        <h1 style={{ fontSize: 30 }} className={gold ? 'gold' : ''}>{title}</h1>
        {podium > 0 && <p className="small mono" style={{ margin: '4px 0 0' }}>{t.demo.leaguePos(rank)}</p>}
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {t.demo.finalLine(me.points, me.wins, me.draws, me.losses, fmtPct(me.returnSum))}
        </p>
        <p className="small" style={{ margin: '10px 0 0' }}>
          {zone === 'promotion'
            ? t.demo.promoText(`$${DIVISIONS.C.minLockedUsd.toLocaleString('en-US')}`)
            : zone === 'relegation'
              ? t.demo.relegText
              : t.demo.midText}
        </p>
      </motion.div>
      <PlayoffCard season={season} />
      <Settlement rank={podium || 99} season={season} shared={shared} onClosed={onClosed} />
    </>
  );
}

function PlayoffCard({ season }: { season: SeasonData }) {
  const { t, club } = useI18n();
  const { semis, final } = season.playoff;
  const tie = (x: (typeof semis)[number]) => (
    <div key={x.home + x.away} className="row between small" style={{ gap: 8 }}>
      <span style={{ fontWeight: x.winner === x.home ? 800 : 400, color: x.home === USER_CLUB ? 'var(--ice)' : undefined }}>{club(x.home)}</span>
      <span className="mono muted">{fmtPct(x.homeRet)} × {fmtPct(x.awayRet)}</span>
      <span style={{ fontWeight: x.winner === x.away ? 800 : 400, color: x.away === USER_CLUB ? 'var(--ice)' : undefined, textAlign: 'right' }}>{club(x.away)}</span>
    </div>
  );
  return (
    <motion.div className="card playoff-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
      <div className="eyebrow gold">🏆 {t.demo.playoffTitle}</div>
      <div className="small muted mt8">{t.demo.semis}</div>
      <div className="stack mt8" style={{ gap: 6 }}>{semis.map(tie)}</div>
      <div className="small muted mt12">{t.demo.finalTie}</div>
      <div className="mt8">{tie(final)}</div>
    </motion.div>
  );
}

function Settlement({ rank, season, shared, onClosed }: { rank: number; season: SeasonData; shared: SharedRun | null; onClosed: () => void }) {
  const { connection } = useConnection();
  const { t } = useI18n();
  const walletPayer = useWalletPayer();
  const { publicKey } = useWallet();
  const profile = useProfile();
  const { club } = useI18n();
  const [sponsor, setSponsor] = useState<Payer | null>(null);
  useEffect(() => {
    let alive = true;
    sponsorPayer()
      .then((p) => alive && setSponsor(p))
      .catch(() => alive && setSponsor(null));
    return () => {
      alive = false;
    };
  }, []);
  const payer = walletPayer ?? sponsor;
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [sigs, setSigs] = useState<Partial<Record<SettlementStep['key'], string>>>({});
  const [result, setResult] = useState<SettlementResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Vez do usuário: a plataforma já montou o cofre; a carteira abre no toque dele.
  const [userTurn, setUserTurn] = useState<(() => void) | null>(null);

  const steps: { key: SettlementStep['key']; label: string }[] = [
    { key: 'deposit', label: t.demo.stepDeposit },
    { key: 'settle', label: t.demo.stepSettle },
    { key: 'withdraw', label: t.demo.stepWithdraw },
  ];

  const run = async () => {
    if (!payer) return;
    setState('running');
    setErr(null);
    setSigs({});
    haptic.tap();
    try {
      // Depósito feito no card da Home: a Demo usa esse cofre (já com o depósito dentro) e, ao fechar, libera o capital.
      const pending = !shared && walletPayer && publicKey ? loadDemoVault(publicKey) : null;
      const live = pending && publicKey && (await demoVaultLocked(connection, publicKey, pending)) ? pending : null;
      const existing = shared ? { leagueId: shared.leagueId, principal: shared.principal } : live ? { leagueId: BigInt(live.leagueId), principal: BigInt(usdLamports(live.usd)) } : undefined;
      // A carteira do jogador só entra quando o depósito dele já está no cofre: aí ela só recebe
      // (payout pago pela plataforma) e não assina nada. Sem depósito, a temporada roda inteira
      // pela patrocinadora; a carteira nunca banca cofre nem bots.
      // O patrocinador da demo vem do servidor; se ainda não chegou (toque rápido), busca agora em vez de
      // seguir sem ele: sem patrocinador, a carteira pareceria bancar os robôs e a guarda bloquearia.
      const house = sponsor ?? (await sponsorPayer().catch(() => null));
      if (house && !sponsor) setSponsor(house);
      const runner = existing && walletPayer ? walletPayer : house;
      if (!runner || !house) throw new Error(t.sim.realNoSponsor);
      // Pódio on-chain = pódio do mata-mata, seja de jogador real ou de bot.
      const owner = (clubId: string, bots: PublicKey[]) =>
        clubId === USER_CLUB ? runner.publicKey : addressOfClub(clubId) ? new PublicKey(addressOfClub(clubId)!) : bots[Number(clubId.slice(1)) - 1]!;
      const r = await runSeasonSettlement(connection, runner, rank > 3 ? 0 : rank, (k, sig) => {
        setSigs((s) => ({ ...s, [k]: sig }));
        haptic.chain();
        ping(k === 'withdraw' ? 1320 : 980);
      }, {
        sponsor: house,
        clubs: CLUB_IDS.length,
                existing,
        members: shared?.members,
        winners: shared ? (bots) => season.playoff.podium.slice(0, 3).map((c) => owner(c, bots)) : undefined,
      });
      if (publicKey) saveDemoVault(publicKey, null);
      if (shared && profile.auth && publicKey) {
        const table = season.rounds.at(-1)!.table;
        const result: LeagueResult = {
          table: table.map((row) => ({
            team: club(row.clubId),
            address: row.clubId === USER_CLUB ? publicKey.toBase58() : (addressOfClub(row.clubId) ?? undefined),
            pts: row.points,
          })),
          podium: season.playoff.podium.slice(0, 3).map((c) => club(c)),
          prizes: r.prizes,
          principal: r.principalPerPlayer,
          yieldLamports: r.yieldLamports,
          sigs: r.sigs,
          from: season.from.toISOString(),
          to: season.to.toISOString(),
        };
        await closeLeague(profile.auth, shared.league.id, result).catch(() => {});
        onClosed();
      }
      setResult(r);
      setState('done');
      championship();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setState('error');
    } finally {
      setUserTurn(null);
    }
  };

  const running = state === 'running';
  const { go } = useGame();
  return (
    <motion.div className="card glow" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
      <div className="row between">
        <div>
          <div className="eyebrow lime">{t.demo.chainEyebrow}</div>
          <h3 className="mt8">{t.demo.chainTitle}</h3>
        </div>
        <span style={{ fontSize: 34 }}>🔐</span>
      </div>
      <p className="small muted" style={{ margin: '8px 0 12px' }}>
        {t.demo.payer} <b style={{ color: 'var(--ice)' }}>{walletPayer ? payer?.label : payer ? t.demo.sponsorPayer : '—'}</b>
        {!walletPayer && t.demo.connectHint}
      </p>

      <div className="steps">
        {steps.map((s, i) => {
          const sig = sigs[s.key];
          const isRunning = running && !sig && steps.slice(0, i).every((p) => sigs[p.key]);
          return (
            <div key={s.key} className={`step ${sig ? 'done' : isRunning ? 'run' : ''}`}>
              <span className="st">{sig ? '✓' : isRunning ? '' : i + 1}</span>
              <span>{s.label}</span>
              {sig ? (
                <a className="small" href={explorer('tx', sig)} target="_blank" rel="noreferrer">tx ↗</a>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>

      {err && <div className="tip mt12" style={{ borderColor: 'var(--red)', color: '#ffd0d8', background: 'rgba(255,90,118,.08)' }}>⚠️ {err}</div>}

      {!profile.signedIn ? (
        <div className="stack mt16" style={{ gap: 8 }}>
          <p className="sim-seal small">🔒 {t.demo.guestLocked}</p>
          <button className="btn primary block" onClick={() => go('home')}>{publicKey ? t.demo.guestCtaSign : t.demo.guestCta}</button>
        </div>
      ) : userTurn ? (
        <button
          className="btn primary block mt16"
          onClick={() => {
            haptic.tap();
            const go = userTurn;
            setUserTurn(null);
            go();
          }}
        >
          {t.demo.signYours}
        </button>
      ) : state !== 'done' && (
        <button className="btn primary block mt16" onClick={run} disabled={!payer || running}>
          {running ? t.demo.running : state === 'error' ? t.demo.retry : t.demo.run}
        </button>
      )}

      {result && <SettlementSummary r={result} rank={rank} />}
      {walletPayer && (
        <p style={{ margin: '10px 0 0' }}>
          <WalletBalance refreshKey={sigs.withdraw} />
        </p>
      )}
    </motion.div>
  );
}

function SettlementSummary({ r, rank }: { r: SettlementResult; rank: number }) {
  const { t } = useI18n();
  const L = t.demo.splitRows;
  const rows = [
    [L.first, r.split.first, 'var(--gold)', 1],
    [L.second, r.split.second, '#e6e6e6', 2],
    [L.third, r.split.third, '#d08a4e', 3],
    [L.worldCup, r.split.worldCup, 'var(--lime)', 0],
    [L.treasury, r.split.treasury, 'var(--muted)', 0],
  ] as const;
  const max = r.split.first;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt16">
      <div className="grid2">
        <div className="stat">
          <div className="eyebrow">{t.demo.principalBack}</div>
          <div className="v lime">
            <CountUp to={sol(r.userPrincipalBack)} format={(v) => `◎ ${v.toFixed(4)}`} />
          </div>
          <div className="small lime">100% ✓</div>
        </div>
        <div className="stat">
          <div className="eyebrow">{t.demo.yourPrize}</div>
          <div className="v gold">
            <CountUp to={sol(r.userPrize)} format={(v) => `◎ ${v.toFixed(6)}`} />
          </div>
          <div className="small muted">{rank <= 3 ? t.demo.place(rank) : t.demo.outsideG3}</div>
        </div>
      </div>
      <div className="eyebrow mt16">{t.demo.leagueYield(sol(r.yieldLamports).toFixed(6))}</div>
      <div className="split mt8">
        {rows.map(([label, v, color, pos], i) => (
          <div className="bar" key={label}>
            <span style={{ fontWeight: pos === rank ? 800 : 400, color: pos === rank ? 'var(--ice)' : undefined }}>{label}</span>
            <div className="track">
              <motion.div className="fill" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${(v / max) * 100}%` }} transition={{ delay: 0.2 + i * 0.1, type: 'spring', stiffness: 80, damping: 15 }} />
            </div>
            <span className="mono small" style={{ textAlign: 'right' }}>◎{sol(v).toFixed(5)}</span>
          </div>
        ))}
      </div>
      <a className="chip lime mt12" href={explorer('address', r.division.toBase58())} target="_blank" rel="noreferrer">
        {t.demo.vaultLink}
      </a>
    </motion.div>
  );
}

/** Liga compartilhada no início da Demo: quem está nela, quem está fechando e o último resultado. */
function LeagueStatus({ mine, last, me }: { mine: SharedLeague | null; last: SharedLeague | null; me: string | null }) {
  const { t } = useI18n();
  const mineRow = last?.result?.table.findIndex((r) => r.address === me) ?? -1;
  return (
    <>
      {mine && (
        <div className="card">
          <div className="eyebrow lime">{t.demo.leagueMine(mine.id.slice(-5), mine.members.length)}</div>
          <div className="row mt8" style={{ gap: 6, flexWrap: 'wrap' }}>
            {mine.members.map((m) => (
              <span key={m.address} className={`chip ${m.address === me ? 'lime' : ''}`}>⚽ {m.team ?? `${m.address.slice(0, 4)}…`}</span>
            ))}
          </div>
          {mine.status === 'closing' && mine.closer?.address !== me && <p className="small mt8">⏳ {t.demo.leagueBusy(mine.closer?.team ?? '—')}</p>}
          {mine.status === 'open' && <p className="muted small mt8" style={{ margin: '8px 0 0' }}>{t.demo.leagueHint}</p>}
        </div>
      )}
      {!mine && last?.result && (
        <div className="card gold-glow">
          <div className="eyebrow gold">{t.demo.leagueLast(last.closer?.team ?? '—')}</div>
          <p className="small mt8" style={{ margin: '8px 0 0' }}>🏆 {last.result.podium.join(' · ')}</p>
          {mineRow >= 0 && (
            <p className="small" style={{ margin: '6px 0 0' }}>
              {t.demo.leagueYou(mineRow + 1, last.result.table[mineRow]!.pts)} · {t.demo.leaguePrize(sol(last.result.prizes[me!] ?? 0).toFixed(6))} · {t.demo.leaguePrincipal}
            </p>
          )}
          {last.result.sigs.withdraw && (
            <a className="small" href={explorer('tx', last.result.sigs.withdraw)} target="_blank" rel="noreferrer">tx ↗</a>
          )}
        </div>
      )}
    </>
  );
}
