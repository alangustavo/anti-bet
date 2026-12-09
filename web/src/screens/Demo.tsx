import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import type { Transaction, Keypair } from '@solana/web3.js';
import { botLineup, dailyReturns, DIVISIONS, LEAGUE, simulateSeason, zoneOf, type Lineup, type SeasonRound } from '@engine';
import { useGame } from '../lib/store';
import { dailyCloses, pool, type Asset } from '../lib/market';
import { BOT_IDS, CLUB_COLORS, CLUB_NAMES, fmtPct, toPool, USER_CLUB } from '../lib/squad';
import { explorer, runSeasonSettlement, sol, sponsorPayer, type Payer, type SettlementResult, type SettlementStep } from '../lib/solana';
import { CountUp, Scoreboard } from '../components/ui';
import { championship, crowd, goalBurst, haptic, ping, whistle } from '../lib/fx';

type Phase = 'intro' | 'loading' | 'playing' | 'final';

interface SeasonData {
  rounds: SeasonRound[];
  from: Date;
  to: Date;
  assets: number;
}

const SEASON_MS = 15_000;

/** Ativos da liga: goleiros + os mais baratos de cada linha (para os bots caberem no orçamento) + o elenco do usuário. */
function seasonPool(assets: Asset[], lineup: Lineup): Asset[] {
  const cap = DIVISIONS.D.maxPrice ?? Infinity;
  const pick = (pos: Asset['position'], n: number) =>
    assets
      .filter((a) => a.position === pos)
      .sort((a, b) => (a.price <= cap ? 0 : 1) - (b.price <= cap ? 0 : 1) || a.price - b.price)
      .slice(0, n);
  const ids = new Set([...pick('GK', 3), ...pick('DEF', 12), ...pick('MID', 12), ...pick('FWD', 14)].map((a) => a.id));
  lineup.picks.forEach((p) => ids.add(p.assetId));
  return assets.filter((a) => ids.has(a.id));
}

async function buildSeason(assets: Asset[], lineup: Lineup, offset: number, onProgress: (done: number, total: number) => void): Promise<SeasonData> {
  const league = seasonPool(assets, lineup);
  let done = 0;
  const series = await pool(league, 8, async (a) => {
    const s = await dailyCloses(a.id, 90);
    onProgress(++done, league.length);
    return [a.id, s] as const;
  });

  // Alinha por dia (UTC) e fica só com os dias em que todos os ativos têm vela.
  const day = (t: number) => Math.floor(t / 86_400_000);
  const maps = series.map(([id, s]) => [id, new Map(s.map((c) => [day(c.t), c.close]))] as const);
  const common = [...maps[0]![1].keys()].filter((d) => maps.every(([, m]) => m.has(d))).sort((x, y) => x - y);
  const need = LEAGUE.rounds + 1;
  if (common.length < need) throw new Error(`Só há ${common.length} dias em comum entre os ativos; preciso de ${need}.`);
  const end = common.length - offset;
  const window = common.slice(Math.max(0, end - need), end);
  const closes = Object.fromEntries(maps.map(([id, m]) => [id, window.map((d) => m.get(d)!)]));
  const returns = dailyReturns(closes);

  const p = toPool(league);
  const lineups: Record<string, Lineup> = { [USER_CLUB]: lineup };
  for (const id of BOT_IDS) lineups[id] = botLineup(id, p, 'D', `temporada-${window[0]}`);
  const rounds = simulateSeason([USER_CLUB, ...BOT_IDS], (c) => lineups[c]!, returns);
  return { rounds, from: new Date(window[0]! * 86_400_000), to: new Date(window.at(-1)! * 86_400_000), assets: league.length };
}

function useWalletPayer(): Payer | null {
  const { publicKey, sendTransaction, wallet } = useWallet();
  return useMemo(() => {
    if (!publicKey) return null;
    return {
      publicKey,
      label: wallet?.adapter.name ?? 'Carteira',
      async send(conn, tx: Transaction, extra: Keypair[]) {
        const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
        tx.recentBlockhash = blockhash;
        tx.feePayer = publicKey;
        const sig = await sendTransaction(tx, conn, { signers: extra });
        await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
        return sig;
      },
    } satisfies Payer;
  }, [publicKey, sendTransaction, wallet]);
}

export default function Demo() {
  const { assets, lineup, loading } = useGame();
  const [phase, setPhase] = useState<Phase>('intro');
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [season, setSeason] = useState<SeasonData | null>(null);
  const [round, setRound] = useState(0);
  const [offset, setOffset] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  const start = async (off = offset) => {
    if (!lineup || !assets.length) return;
    setErr(null);
    setPhase('loading');
    setProgress([0, 0]);
    try {
      const s = await buildSeason(assets, lineup, off, (d, t) => setProgress([d, t]));
      setSeason(s);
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
      setErr(e instanceof Error ? e.message : String(e));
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
      setFlash(mine - theirs >= 2 ? 'GOLEADA!' : 'VITÓRIA!');
      if (mine - theirs >= 2) goalBurst(0.5, 0.25);
    } else if (mine === theirs) setFlash(null);
    else {
      haptic.bad();
      setFlash(null);
    }
    const t = setTimeout(() => setFlash(null), 300);
    return () => clearTimeout(t);
  }, [myMatch]);

  if (loading || !lineup) return <div className="skeleton mt16" style={{ height: 300 }} />;

  return (
    <div>
      <div className="row between" style={{ marginTop: 4 }}>
        <div>
          <div className="eyebrow lime">Modo Demo · Juízes</div>
          <h2 className="mt8">Temporada relâmpago</h2>
        </div>
        <span className="chip lime"><span className="dot" /> Série D</span>
      </div>

      <AnimatePresence mode="wait">
        {phase === 'intro' && (
          <motion.div key="intro" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="stack mt16">
            <div className="card glow">
              <div className="row" style={{ gap: 14 }}>
                <motion.div style={{ fontSize: 54 }} animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 2.4 }}>⏱️</motion.div>
                <div>
                  <h3>38 dias reais em 15 segundos</h3>
                  <p className="muted small" style={{ margin: '4px 0 0' }}>
                    Velas diárias da CoinGecko Analyst API. 20 clubes, turno e returno, mando de campo, Empate Espelho e desempate por vitórias.
                  </p>
                </div>
              </div>
              <ol className="small muted" style={{ margin: '14px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
                <li>Seu elenco enfrenta 19 clubes-bot com dados reais do mercado.</li>
                <li>No fim, o top 3 vai para a Solana: cofre, yield e split 40/22/13/20/5.</li>
                <li>Todo mundo, inclusive quem caiu, saca 100% do principal.</li>
              </ol>
            </div>
            {err && <div className="card" style={{ borderColor: 'var(--red)' }}>⚠️ {err}</div>}
            <button className="btn primary block" onClick={() => start()}>🏁 Apito inicial</button>
          </motion.div>
        )}

        {phase === 'loading' && (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="card mt16 center">
            <motion.div style={{ fontSize: 56 }} animate={{ y: [0, -24, 0] }} transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}>⚽</motion.div>
            <h3 className="mt8">Puxando velas diárias reais</h3>
            <p className="muted small">
              CoinGecko · {progress[0]}/{progress[1] || '…'} ativos · 90 dias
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
                    <span className="chip" style={{ marginLeft: 6 }}>{myMatch.home === USER_CLUB ? '🏠 Em casa · capitão 2,5×' : '✈️ Fora · escudo 50%'}</span>
                  </>
                }
                bottom={
                  <div className="row between small mono">
                    <span className={myMatch.result.home.ret >= 0 ? 'up' : 'down'}>{fmtPct(myMatch.result.home.ret)}</span>
                    <span className="muted">
                      {myMatch.result.mirror ? '🪞 Empate Espelho' : myMatch.result.counterAttack ? '🔁 Contra-ataque' : 'retorno ponderado do dia'}
                    </span>
                    <span className={myMatch.result.away.ret >= 0 ? 'up' : 'down'}>{fmtPct(myMatch.result.away.ret)}</span>
                  </div>
                }
              />
            )}
            {phase === 'final' && <FinalReveal season={season} />}
            <LeagueTable rows={current?.table ?? season.rounds[0]!.table} />
            {current && phase === 'playing' && <RoundResults round={current} />}
            {phase === 'final' && (
              <div className="row">
                <button
                  className="btn ghost block"
                  onClick={() => {
                    const o = (offset + 7) % 45;
                    setOffset(o);
                    void start(o);
                  }}
                >
                  🔁 Outra temporada (janela −{(offset + 7) % 45}d)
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
  const total = season.rounds.length;
  const turno = round <= total / 2 ? 'Turno (ida)' : 'Returno (volta)';
  const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row between small">
        <span>
          <b className="mono" style={{ color: 'var(--ice)', fontSize: 15 }}>Rodada {Math.max(1, round)}/{total}</b> <span className="muted">· {turno}</span>
        </span>
        <span className="muted mono">{fmt(season.from)} → {fmt(season.to)}</span>
      </div>
      <div className="progress mt8">
        <motion.div animate={{ width: `${(round / total) * 100}%` }} transition={{ ease: 'linear', duration: 0.3 }} />
      </div>
      <div className="small muted mt8">{season.assets} ativos reais · 380 jogos · dados CoinGecko</div>
    </div>
  );
}

function LeagueTable({ rows }: { rows: SeasonRound['table'] }) {
  return (
    <div className="card" style={{ padding: 10 }}>
      <div className="table">
        <div className="tr head">
          <span>#</span>
          <span>Clube</span>
          <span className="n">V</span>
          <span className="n">E</span>
          <span className="n">D</span>
          <span className="pts">Pts</span>
        </div>
        {rows.map((r, i) => {
          const zone = zoneOf(i + 1);
          return (
            <motion.div
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              key={r.clubId}
              className={`tr ${r.clubId === USER_CLUB ? 'me' : ''} ${zone === 'promotion' ? 'promo' : zone === 'relegation' ? 'releg' : ''}`}
            >
              <span className="pos">{i + 1}</span>
              <span className="club">
                <i style={{ background: CLUB_COLORS[r.clubId] }} />
                {CLUB_NAMES[r.clubId]}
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
        <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--lime)' }} /> G-3 · sobe e divide 75% do yield</span>
        <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--red)' }} /> Z-4</span>
      </div>
    </div>
  );
}

function RoundResults({ round }: { round: SeasonRound }) {
  const short = (id: string) => (CLUB_NAMES[id] ?? id).split(' ').slice(-1)[0];
  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="eyebrow">Outros jogos da rodada</div>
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

function FinalReveal({ season }: { season: SeasonData }) {
  const table = season.rounds.at(-1)!.table;
  const rank = table.findIndex((r) => r.clubId === USER_CLUB) + 1;
  const me = table[rank - 1]!;
  const zone = zoneOf(rank);
  useEffect(() => {
    if (zone === 'promotion') {
      championship();
      crowd(1.2);
      haptic.goal();
    } else {
      ping(520);
    }
  }, [zone]);
  const title = rank === 1 ? 'CAMPEÃO DA SÉRIE D!' : zone === 'promotion' ? `${rank}º LUGAR · ACESSO!` : zone === 'relegation' ? `${rank}º lugar · Z-4` : `${rank}º lugar`;
  return (
    <>
      <motion.div
        className={`card ${zone === 'promotion' ? 'gold-glow' : 'glow'} center`}
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      >
        <motion.div style={{ fontSize: 64 }} animate={{ rotate: [0, -10, 10, 0], scale: [1, 1.1, 1] }} transition={{ duration: 1.2, repeat: 2 }}>
          {rank === 1 ? '🏆' : zone === 'promotion' ? '🥇' : zone === 'relegation' ? '🛟' : '⚽'}
        </motion.div>
        <h1 style={{ fontSize: 30 }} className={zone === 'promotion' ? 'gold' : ''}>{title}</h1>
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {me.points} pts · {me.wins}V {me.draws}E {me.losses}D · saldo de retorno {fmtPct(me.returnSum)}
        </p>
        <p className="small" style={{ margin: '10px 0 0' }}>
          {zone === 'promotion'
            ? 'Sobe para a Série C e libera as Ações Tokenizadas.'
            : zone === 'relegation'
              ? 'Ficou no Z-4, mas o principal volta inteiro. Sem perda, só aprendizado.'
              : 'Fora do G-3: sem prêmio desta vez, mas 100% do principal volta.'}
        </p>
      </motion.div>
      <Settlement rank={rank} />
    </>
  );
}

function Settlement({ rank }: { rank: number }) {
  const { connection } = useConnection();
  const walletPayer = useWalletPayer();
  const sponsor = useMemo(() => sponsorPayer(), []);
  const payer = walletPayer ?? sponsor;
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [sigs, setSigs] = useState<Partial<Record<SettlementStep['key'], string>>>({});
  const [result, setResult] = useState<SettlementResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const steps: { key: SettlementStep['key']; label: string }[] = [
    { key: 'deposit', label: 'Cofre da liga + depósitos + yield (≈7% a.a.)' },
    { key: 'settle', label: 'Settle: split 40/22/13/20/5 do yield' },
    { key: 'withdraw', label: 'Saque de 100% do principal' },
  ];

  const run = async () => {
    if (!payer) return;
    setState('running');
    setErr(null);
    setSigs({});
    haptic.tap();
    try {
      const r = await runSeasonSettlement(connection, payer, rank, (k, sig) => {
        setSigs((s) => ({ ...s, [k]: sig }));
        haptic.chain();
        ping(k === 'withdraw' ? 1320 : 980);
      });
      setResult(r);
      setState('done');
      championship();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setState('error');
    }
  };

  const running = state === 'running';
  return (
    <motion.div className="card glow" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
      <div className="row between">
        <div>
          <div className="eyebrow lime">Solana devnet · transação real</div>
          <h3 className="mt8">Fechar a temporada on-chain</h3>
        </div>
        <span style={{ fontSize: 34 }}>🔐</span>
      </div>
      <p className="small muted" style={{ margin: '8px 0 12px' }}>
        Pagadora: <b style={{ color: 'var(--ice)' }}>{payer?.label ?? '—'}</b>
        {!walletPayer && ' · conecte sua carteira (devnet) no topo para assinar você mesmo.'}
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

      {state !== 'done' && (
        <button className="btn primary block mt16" onClick={run} disabled={!payer || running}>
          {running ? 'Assinando na Solana…' : state === 'error' ? 'Tentar de novo' : '⛓️ Executar na Solana'}
        </button>
      )}

      {result && <SettlementSummary r={result} rank={rank} />}
    </motion.div>
  );
}

function SettlementSummary({ r, rank }: { r: SettlementResult; rank: number }) {
  const rows = [
    ['🥇 Campeão', r.split.first, 'var(--gold)', 1],
    ['🥈 Vice', r.split.second, '#e6e6e6', 2],
    ['🥉 3º lugar', r.split.third, '#d08a4e', 3],
    ['🏆 Copa do Mundo', r.split.worldCup, 'var(--lime)', 0],
    ['🏛️ Protocolo', r.split.treasury, 'var(--muted)', 0],
  ] as const;
  const max = r.split.first;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt16">
      <div className="grid2">
        <div className="stat">
          <div className="eyebrow">Principal devolvido</div>
          <div className="v lime">
            <CountUp to={sol(r.userPrincipalBack)} format={(v) => `◎ ${v.toFixed(4)}`} />
          </div>
          <div className="small lime">100% ✓</div>
        </div>
        <div className="stat">
          <div className="eyebrow">Seu prêmio</div>
          <div className="v gold">
            <CountUp to={sol(r.userPrize)} format={(v) => `◎ ${v.toFixed(6)}`} />
          </div>
          <div className="small muted">{rank <= 3 ? `${rank}º lugar` : 'fora do G-3'}</div>
        </div>
      </div>
      <div className="eyebrow mt16">Yield da liga: ◎ {sol(r.yieldLamports).toFixed(6)}</div>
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
        Cofre desta liga no Explorer ↗
      </a>
    </motion.div>
  );
}
