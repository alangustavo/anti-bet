// Simulações da Home: o depósito no cofre e o investidor criando uma liga patrocinada.
// Sem login, nada assina transação: o estado fica no localStorage. Com a carteira conectada e
// assinada, o depósito vira uma transação real no devnet (cofres de entrada da Temporada 1).
import { WalletBalance } from './Balance';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { coachDossier, DIVISION_ORDER, DIVISIONS, fundedUpTo, SEASON } from '@engine';
import { useGame } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { fmtPct, USER_CLUB } from '../lib/squad';
import { cg } from '../lib/market';
import { useSeasonHistory } from '../screens/Sponsor';
import { haptic } from '../lib/fx';
import { CgCredit, Crest, Sheet, rise } from './ui';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useProfile } from '../lib/profile';
import { MWA_NAME } from '../lib/mwa';
import { joinLeague, leagueState, registerLeague, type SharedLeague } from '../lib/league';
import type { WalletAuth } from '../lib/profile';
import { DEMO_TIERS, divisionPda, demoDepositTx, demoVaultLocked, explorer, loadDemoVault, openDemoVault, saveDemoVault, sendViaWallet, sol, sponsorPayer, usdLamports, type DemoVault } from '../lib/solana';

const usd = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 2 : 0 })}`;
const load = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d;
  } catch {
    return d;
  }
};
const save = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

/* ───────────────────────── Depósito ───────────────────────────────── */

const DEP_KEY = 'antibet:sim:deposit:v1';
const AMOUNTS = [10, 25, 50, 100, 200, 500, 1000, 2500];
/** Rendimento ilustrativo, o mesmo usado na liquidação da demo on-chain. */
const APY = 0.07;

/** Taxas + aluguel da conta Player (~0,0015 SOL) com folga. */
const FEE_MARGIN = 3_000_000;
/** Vagas da liga (o resto da tabela é completado com bots). */
const MAX_SEATS = 28;
const solStr = (lamports: number) => sol(lamports).toLocaleString('en-US', { maximumFractionDigits: 4 });

/** Estado on-chain do jogador logado: saldo e o depósito que espera a Demo (cofre da demo). */
function useDemoChain(enabled: boolean, auth: WalletAuth | null) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const [vault, setVault] = useState<DemoVault | null>(null);
  const [league, setLeague] = useState<SharedLeague | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled || !publicKey) {
      setVault(null);
      setBalance(null);
      return;
    }
    let alive = true;
    const v = loadDemoVault(publicKey);
    Promise.all([connection.getBalance(publicKey, 'confirmed'), v ? demoVaultLocked(connection, publicKey, v) : Promise.resolve(false)])
      .then(([b, locked]) => {
        if (!alive) return;
        setBalance(b);
        // A Demo já liquidou e devolveu: o capital está livre de novo.
        if (v && !locked) saveDemoVault(publicKey, null);
        setVault(v && locked ? v : null);
        if (!v || !locked) return setLeague(null);
        // Liga compartilhada do depósito; se o registro de membro falhou antes, refaz.
        return leagueState(publicKey.toBase58()).then(async (st) => {
          let l = st.mine?.id === v.leagueId ? st.mine : null;
          if (!l && auth) l = (await joinLeague(auth, v.leagueId, '').catch(() => null))?.league ?? null;
          if (alive) setLeague(l);
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, publicKey, connection, tick, auth]);
  return { balance, vault, league, refresh: () => setTick((x) => x + 1) };
}

/** `autoOpen`: abre o depósito já na montagem (Demo sem depósito). `onDeposited`: avisa quem embute o card. */
export function DepositCard({ autoOpen = false, onDeposited }: { autoOpen?: boolean; onDeposited?: () => void } = {}) {
  const { t } = useI18n();
  const { notify, go } = useGame();
  const profile = useProfile();
  const real = profile.signedIn;
  const { connection } = useConnection();
  const { publicKey, sendTransaction, wallet } = useWallet();
  const chain = useDemoChain(real, profile.auth);
  // Cofre aberto pela patrocinadora, esperando a assinatura do usuário (segundo toque).
  const [ready, setReady] = useState<{ leagueId: bigint; usd: number } | null>(null);
  const [locked, setLocked] = useState<number | null>(() => load<number | null>(DEP_KEY, null));
  const [open, setOpen] = useState(autoOpen);
  const [amount, setAmount] = useState(locked ?? 50);
  const [sending, setSending] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const division = (id: string) => t.home.divisionName(id);
  const entry = DIVISION_ORDER[0]!;
  const amounts: readonly number[] = real ? DEMO_TIERS : AMOUNTS;
  const pick = amounts.includes(amount) ? amount : 50;
  const top = fundedUpTo(pick);
  // Rendimento sobre a janela da temporada: 54 rodadas + 4 dias de mata-mata + liquidação.
  const seasonYield = pick * APY * ((SEASON.rounds + SEASON.playoffDays + 1) / 365);
  const tier = real ? { usd: pick, lamports: usdLamports(pick) } : undefined;
  const lowBalance = real && tier && chain.balance !== null && chain.balance < tier.lamports + FEE_MARGIN;
  // Um depósito por vez: fica travado até a Demo liquidar e devolver.
  const already = !!chain.vault;

  const confirmSim = () => {
    haptic.goal();
    save(DEP_KEY, pick);
    setLocked(pick);
    setOpen(false);
    notify(t.sim.depDone);
  };

  // 1º toque: a patrocinadora abre o cofre (e espera finalizar). 2º toque: a carteira assina o depósito,
  // direto no gesto, como a carteira mobile exige.
  const confirmReal = async () => {
    if (!publicKey || !tier) return;
    if (!profile.auth || !profile.team) return setErr(t.sim.realNeedTeam);
    const auth = profile.auth;
    setSending(true);
    setErr(null);
    // Depósito na liga e registro como membro (o depósito on-chain vale mesmo se o registro falhar:
    // o card refaz o registro depois).
    const deposit = async (leagueId: bigint) => {
      const s = await sendViaWallet(connection, sendTransaction, publicKey, demoDepositTx(publicKey, leagueId), [], wallet?.adapter.name === MWA_NAME);
      saveDemoVault(publicKey, { leagueId: leagueId.toString(), usd: pick });
      await joinLeague(auth, leagueId.toString(), s).catch(() => {});
      setReady(null);
      haptic.goal();
      setSig(s);
      notify(t.sim.realDone);
      chain.refresh();
      onDeposited?.();
    };
    try {
      if (ready && ready.usd === pick) return await deposit(ready.leagueId);
      // Liga aberta desta faixa com vaga: entra nela no mesmo toque (a carteira abre direto).
      const open = (await leagueState(publicKey.toBase58())).open[String(pick)];
      if (open && open.status === 'open' && open.members.length < MAX_SEATS) {
        const info = await connection.getAccountInfo(divisionPda(BigInt(open.id)), 'confirmed');
        if (info && info.data[58]! < MAX_SEATS) return await deposit(BigInt(open.id));
      }
      // Nenhuma: a patrocinadora abre o cofre e ele vira a liga aberta da faixa (2º toque assina).
      const house = await sponsorPayer();
      if (!house) throw new Error(t.sim.realNoSponsor);
      const created = await openDemoVault(connection, house, pick);
      const reg = await registerLeague(auth, pick, created);
      setReady({ leagueId: BigInt(reg.leagueId), usd: pick });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const mine = real && chain.vault ? { usd: chain.vault.usd, lamports: usdLamports(chain.vault.usd) } : null;

  return (
    <>
      <motion.button variants={rise} className="cta-tile deposit-tile" data-mode={real ? 'real' : 'sim'} onClick={() => (haptic.tap(), setOpen(true))}>
        {mine ? (
          <>
            <div className="eyebrow lime">{t.sim.depMine} · {t.sim.realBadge}</div>
            <h3 className="mt8 mono">{t.sim.realLocked(usd(mine.usd), division(entry))}</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>{solStr(mine.lamports)} SOL · {t.sim.realUntil}</p>
            <p style={{ margin: '4px 0 0' }}><WalletBalance refreshKey={sig} /></p>
          </>
        ) : !real && locked !== null ? (
          <>
            <div className="eyebrow lime">{t.sim.depMine} · {t.sim.badge}</div>
            <h3 className="mt8 mono">{t.sim.depLocked(usd(locked), division(entry))}</h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>{t.sim.depChange} →</p>
          </>
        ) : (
          <>
            <div className="eyebrow lime">{real ? t.sim.realBadge : t.sim.badge}</div>
            <h3 className="mt8">{t.sim.depCta}</h3>
            <p className="muted small" style={{ margin: '4px 0 0', maxWidth: 270 }}>{real ? t.sim.realText(solStr(50_000_000)) : t.sim.depCtaText}</p>
          </>
        )}
        <div className="big-ico" style={{ fontSize: 40 }}>🔐</div>
      </motion.button>

      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="stack" style={{ gap: 14 }}>
          <div>
            <span className="chip lime">{real ? t.sim.realBadge : t.sim.badge}</span>
            <h2 className="mt8">{real ? t.sim.realTitle : t.sim.depTitle}</h2>
            {real && tier && <p className="muted small" style={{ margin: '6px 0 0' }}>{t.sim.realText(solStr(tier.lamports))}</p>}
          </div>
          <div>
            <div className="eyebrow">{t.sim.depAmount}</div>
            <div className="row mt8" style={{ gap: 6, flexWrap: 'wrap' }}>
              {amounts.map((a) => (
                <button key={a} className={`chip amount-chip ${pick === a ? 'lime' : ''}`} onClick={() => (haptic.tap(), setAmount(a), setErr(null))}>
                  {usd(a)}
                  {real && chain.vault?.usd === a ? ' ✓' : ''}
                </button>
              ))}
            </div>
          </div>
          <motion.div key={pick} className="card" initial={{ opacity: 0.4, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <div className="amount mono">
              {usd(pick)}
              {real && tier && <span className="muted small"> · {solStr(tier.lamports)} SOL</span>}
            </div>
            <p className="small" style={{ margin: '8px 0 0' }}>
              <b>{t.sim.depStart(division(entry))}</b> {top && top !== entry ? t.sim.depCovers(division(top)) : ''}
            </p>
            <p className="muted small" style={{ margin: '6px 0 0' }}>{t.sim.depYield(usd(seasonYield))}</p>
            {real ? (
              <div className="mt12" style={{ display: 'grid', gap: 4 }}>
                {chain.league && <span className="small mono">{t.sim.realLeague(chain.league.id.slice(-5), chain.league.members.length, MAX_SEATS)}</span>}
                <WalletBalance refreshKey={sig} />
                <span className="muted small">{t.sim.realUntil}</span>
              </div>
            ) : (
              <>
                <div className="ladder mt12">
                  {[...DIVISION_ORDER].reverse().map((id) => {
                    const ok = pick >= DIVISIONS[id].minLockedUsd;
                    return (
                      <div key={id} className={`rung ${id === entry ? 'current' : ''}`} style={{ opacity: ok ? 1 : 0.45 }}>
                        <b>{division(id)}</b>
                        <span className="small mono">
                          {ok ? '✓' : '🔒'} {usd(DIVISIONS[id].minLockedUsd)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="muted small" style={{ margin: '8px 0 0' }}>{t.sim.depMin(usd(DIVISIONS[entry].minLockedUsd))}</p>
              </>
            )}
          </motion.div>
          <div>
            <div className="eyebrow">{t.sim.depUnlocks}</div>
            <div className="stack mt8" style={{ gap: 6 }}>
              {t.sim.depItems.map((x) => (
                <div key={x} className="small">{x}</div>
              ))}
            </div>
          </div>
          {real ? (
            // Fixo no rodapé do painel: em telas baixas o botão ficava escondido abaixo da dobra.
            <div className="stack sheet-cta" style={{ gap: 8 }}>
              {lowBalance && (
                <p className="small" style={{ margin: 0 }}>
                  {t.sim.realLow}{' '}
                  <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">{t.sim.realFaucet}</a>
                </p>
              )}
              {already ? (
                <button className="btn primary block deposit-real" onClick={() => (haptic.tap(), setOpen(false), go('demo'))}>
                  {t.sim.realGoDemo}
                </button>
              ) : (
                <button className="btn primary block deposit-real" disabled={sending || !!lowBalance || !tier} onClick={() => void confirmReal()}>
                  {sending
                    ? ready ? t.sim.realSending : t.sim.realOpening
                    : ready?.usd === pick ? t.sim.realConfirm(solStr(tier?.lamports ?? 0)) : t.sim.realOpen(solStr(tier?.lamports ?? 0))}
                </button>
              )}
              {sig && (
                <a className="chip lime" href={explorer('tx', sig)} target="_blank" rel="noreferrer">{t.sim.realExplorer}</a>
              )}
              {err && <p className="small" style={{ margin: 0, color: 'var(--red, #ff6b6b)' }}>{err}</p>}
            </div>
          ) : (
            <div className="stack sheet-cta" style={{ gap: 8 }}>
              <button className="btn primary block" onClick={confirmSim}>{t.sim.depConfirm(usd(pick))}</button>
              <p className="muted small center" style={{ margin: 0 }}>{t.sim.realSignIn}</p>
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}

/* ───────────────────────── Liga patrocinada ───────────────────────── */

const LG_KEY = 'antibet:sim:leagues:v2';
/** Narrativa → categoria da CoinGecko (null = Top 100 geral). */
const THEMES: Record<string, string | null> = {
  stocks: 'tokenized-stock',
  ai: 'artificial-intelligence',
  depin: 'depin',
  meme: 'meme-token',
  rwa: 'real-world-assets-rwa',
  defi: 'decentralized-finance-defi',
  gaming: 'gaming',
  l1: 'layer-1',
  general: null,
};
const DURATIONS = [7, 14, 30, 58];
const SIZES = [8, 12, 20];
const PRIZES = [250, 1000, 5000];
/** 70% do prêmio vai para o pódio; 20% plataforma; 10% Mundial (padrão aprovado). */
const PODIUM_SHARES: Record<number, number[]> = { 3: [0.35, 0.21, 0.14], 4: [0.28, 0.21, 0.14, 0.07] };
const PLATFORM = 0.2;
const WORLD_CUP_SHARE = 0.1;
const MIN_COINS = 4;
const MAX_COINS_SHOWN = 16;

interface Coin {
  id: string;
  symbol: string;
  image: string;
  change24h: number;
  change7d: number;
  mcap: number;
}
interface CgCoin {
  id: string;
  symbol: string;
  image: string;
  market_cap: number;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency?: number | null;
}
interface SimLeague {
  theme: string;
  coins: number;
  days: number;
  prize: number;
}

const change7d = (s: number[]) => (s.length > 1 && s[0]! > 0 ? s.at(-1)! / s[0]! - 1 : 0);
const categoryCache = new Map<string, Coin[]>();

/** Moedas da narrativa direto da categoria da CoinGecko (inclui ações tokenizadas fora do Top 100). */
function useThemeCoins(theme: string, open: boolean): Coin[] | null {
  const { assets } = useGame();
  const cat = THEMES[theme];
  const [coins, setCoins] = useState<Coin[] | null>(null);
  useEffect(() => {
    if (!open) return;
    if (!cat) {
      setCoins(assets.map((a) => ({ id: a.id, symbol: a.symbol, image: a.image, change24h: a.change24h, change7d: change7d(a.sparkline), mcap: a.mcap })));
      return;
    }
    const hit = categoryCache.get(cat);
    if (hit) return setCoins(hit);
    setCoins(null);
    let alive = true;
    cg<CgCoin[]>('markets', { category: cat, per_page: '50' })
      .then((list) => {
        // Ações tokenizadas vêm de mais de um emissor (NVDAX, NVDAB, NVDAON...): fica uma por ação.
        const key = (sym: string) => (cat === 'tokenized-stock' ? sym.toLowerCase().replace(/(on|[xb])$/, '') : sym.toLowerCase());
        const seen = new Set<string>();
        const out = [...list]
          .sort((x, y) => y.market_cap - x.market_cap)
          .filter((m) => m.market_cap > 0 && !seen.has(key(m.symbol)) && seen.add(key(m.symbol)))
          .map((m) => ({
            id: m.id,
            symbol: m.symbol.toUpperCase(),
            image: m.image,
            change24h: (m.price_change_percentage_24h ?? 0) / 100,
            change7d: (m.price_change_percentage_7d_in_currency ?? 0) / 100,
            mcap: m.market_cap,
          }));
        categoryCache.set(cat, out);
        if (alive) setCoins(out);
      })
      .catch(() => alive && setCoins([]));
    return () => {
      alive = false;
    };
  }, [cat, open, assets]);
  return coins ? [...coins].sort((a, b) => b.mcap - a.mcap).slice(0, MAX_COINS_SHOWN) : null;
}

/** Candidatos: técnicos da última temporada real (38 dias da CoinGecko), do mais consistente ao menos. */
function Applicants({ size, invited, setInvited }: { size: number; invited: string[]; setInvited: (v: string[]) => void }) {
  const { t, club } = useI18n();
  const { season, progress } = useSeasonHistory();
  const ranked = useMemo(() => {
    if (!season) return [];
    return Object.entries(season.lineups)
      .filter(([id]) => id !== USER_CLUB)
      .map(([id, l]) => ({ id, d: coachDossier(l, season.returns, () => 'other') }))
      .sort((a, b) => b.d.consistency - a.d.consistency)
      .slice(0, 24);
  }, [season]);
  if (!season)
    return (
      <p className="muted small">
        {t.sim.lgLoadingCoaches} {progress[1] ? `${progress[0]}/${progress[1]}` : ''}
      </p>
    );
  const toggle = (id: string) => {
    haptic.tap();
    setInvited(invited.includes(id) ? invited.filter((x) => x !== id) : invited.length < size ? [...invited, id] : invited);
  };
  return (
    <>
      <div className="row between mt8">
        <button className="chip lime" onClick={() => (haptic.tap(), setInvited(ranked.slice(0, size).map((r) => r.id)))}>{t.sim.lgInviteTop(size)}</button>
        <span className="small mono">{t.sim.lgInvited(invited.length, size)}</span>
      </div>
      <div className="applicants mt8">
        {ranked.map(({ id, d }) => {
          const on = invited.includes(id);
          return (
            <button key={id} className={`applicant ${on ? 'on' : ''}`} onClick={() => toggle(id)}>
              <span className="check">{on ? '✓' : '+'}</span>
              <Crest club={id} size={26} />
              <span className="who">
                <b>{club(id)}</b>
                <span className="muted small">{t.sim.lgStats(fmtPct(d.totalReturn, 1), d.consistency.toFixed(2))}</span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function SponsoredLeagues() {
  const { t, lang } = useI18n();
  const { notify } = useGame();
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<SimLeague[]>(() => load<SimLeague[]>(LG_KEY, []));
  const [theme, setTheme] = useState('stocks');
  const [picked, setPicked] = useState<string[]>([]);
  const [days, setDays] = useState(30);
  const [size, setSize] = useState(8);
  const [invited, setInvited] = useState<string[]>([]);
  const [podium, setPodium] = useState(3);
  const [prize, setPrize] = useState(1000);
  const coins = useThemeCoins(theme, open);

  // Trocar de narrativa sugere as 8 maiores moedas dela.
  useEffect(() => setPicked(coins ? coins.slice(0, 8).map((c) => c.id) : []), [coins === null, theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setInvited((v) => v.slice(0, size)), [size]);

  const sel = (coins ?? []).filter((c) => picked.includes(c.id));
  const avg = (f: (c: Coin) => number) => (sel.length ? sel.reduce((s, c) => s + f(c), 0) / sel.length : 0);
  const name = t.sim.lgName(t.sim.themeNames[theme] ?? theme);
  const fmtDate = (d: Date) => d.toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const start = new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000);
  const end = new Date(start.getTime() + (days - 1) * 86_400_000);
  const ready = picked.length >= MIN_COINS && invited.length === size;

  const launch = () => {
    haptic.goal();
    const next = [{ theme, coins: picked.length, days, prize }, ...mine].slice(0, 3);
    save(LG_KEY, next);
    setMine(next);
    setOpen(false);
    notify(t.sim.lgDone);
  };

  return (
    <motion.div variants={rise} className="card gold-glow leagues-card">
      <div className="row between">
        <h3>{t.home.leaguesTitle}</h3>
        <span className="chip gold">{t.home.leaguesSoon}</span>
      </div>
      <p className="muted small" style={{ margin: '6px 0 10px' }}>{t.home.leaguesText}</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {t.home.leaguesThemes.map((x) => (
          <span key={x} className="chip">{x}</span>
        ))}
      </div>
      <div className="tip mt12">
        <span>🏆</span>
        <span>{t.home.leaguesExample}</span>
      </div>
      <p className="muted small" style={{ margin: '10px 0 0' }}>{t.home.leaguesAccess}</p>

      {mine.length > 0 && (
        <div className="stack mt12" style={{ gap: 6 }}>
          <div className="eyebrow">{t.sim.lgMine} · {t.sim.badge}</div>
          {mine.map((l, i) => (
            <div key={i} className="row between small sim-league">
              <b>{t.sim.lgName(t.sim.themeNames[l.theme] ?? l.theme)}</b>
              <span className="muted mono">{t.sim.lgSummary(l.coins, usd(l.prize), l.days)}</span>
            </div>
          ))}
        </div>
      )}
      <button className="btn gold block mt12" onClick={() => (haptic.tap(), setOpen(true))}>{t.sim.lgCta}</button>

      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="stack" style={{ gap: 16 }}>
          <div>
            <span className="chip lime">{t.sim.badge}</span>
            <h2 className="mt8">{t.sim.lgTitle}</h2>
          </div>

          <section data-step="1">
            <div className="eyebrow">{t.sim.lgStep1}</div>
            <div className="row mt8" style={{ gap: 6, flexWrap: 'wrap' }}>
              {Object.keys(THEMES).map((k) => (
                <button key={k} className={`chip theme-chip ${theme === k ? 'gold' : ''}`} data-theme={k} onClick={() => (haptic.tap(), setTheme(k))}>
                  {t.sim.themes[k]}
                </button>
              ))}
            </div>
          </section>

          <section data-step="2">
            <div className="eyebrow">{t.sim.lgStep2}</div>
            <p className="muted small" style={{ margin: '4px 0 8px' }}>{t.sim.lgStep2Text(picked.length)}</p>
            {coins === null ? (
              <div className="skeleton" style={{ height: 120 }} />
            ) : coins.length === 0 ? (
              <p className="small">{t.sim.lgNone}</p>
            ) : (
              <div className="coin-pick">
                {coins.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <button key={c.id} className={`coin ${on ? 'on' : ''}`} onClick={() => (haptic.tap(), setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id])))}>
                      <span className="check">{on ? '✓' : ''}</span>
                      <img src={c.image} alt="" />
                      <b>{c.symbol}</b>
                      <span className={`mono small ${c.change7d >= 0 ? 'up' : 'down'}`}>{fmtPct(c.change7d, 1)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <CgCredit />
          </section>

          <section data-step="3">
            <div className="eyebrow">{t.sim.lgStep3}</div>
            <div className="row mt8" style={{ gap: 6, flexWrap: 'wrap' }}>
              {DURATIONS.map((d) => (
                <button key={d} className={`chip duration-chip ${days === d ? 'gold' : ''}`} onClick={() => (haptic.tap(), setDays(d))}>
                  {t.sim.durations[d]}
                </button>
              ))}
            </div>
            <p className="muted small mono" style={{ margin: '6px 0 0' }}>{t.sim.lgRuns(fmtDate(start), fmtDate(end), days)}</p>
          </section>

          <section data-step="4">
            <div className="eyebrow">{t.sim.lgStep4}</div>
            <p className="muted small" style={{ margin: '4px 0 6px' }}>{t.sim.lgStep4Text}</p>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <span className="small muted">{t.sim.lgSize}</span>
              {SIZES.map((n) => (
                <button key={n} className={`chip size-chip ${size === n ? 'gold' : ''}`} onClick={() => (haptic.tap(), setSize(n))}>
                  {n}
                </button>
              ))}
            </div>
            {open && <Applicants size={size} invited={invited} setInvited={setInvited} />}
          </section>

          <section data-step="5">
            <div className="eyebrow">{t.sim.lgStep5}</div>
            <div className="row mt8" style={{ gap: 6 }}>
              {PRIZES.map((p) => (
                <button key={p} className={`chip prize-chip ${prize === p ? 'gold' : ''}`} style={{ padding: '6px 14px', fontSize: 14 }} onClick={() => (haptic.tap(), setPrize(p))}>
                  {usd(p)}
                </button>
              ))}
            </div>
            <div className="row mt8" style={{ gap: 6, alignItems: 'center' }}>
              <span className="small muted">{t.sim.lgPodium}</span>
              {[3, 4].map((n) => (
                <button key={n} className={`chip podium-chip ${podium === n ? 'gold' : ''}`} onClick={() => (haptic.tap(), setPodium(n))}>
                  {n}
                </button>
              ))}
            </div>
            <p className="small" style={{ margin: '8px 0 4px' }}><b>{t.sim.lgSplit}</b></p>
            <div className="split">
              {[
                ...PODIUM_SHARES[podium]!.map((sh, i) => [t.sim.lgPlace(i + 1), sh, i === 0 ? 'var(--gold)' : 'var(--ice)'] as const),
                [t.sim.lgPlatform, PLATFORM, 'var(--muted)'] as const,
                [t.sim.lgWorldCup, WORLD_CUP_SHARE, 'var(--lime)'] as const,
              ].map(([label, sh, color]) => (
                <div className="bar" key={label}>
                  <span>{label}</span>
                  <div className="track">
                    <div className="fill" style={{ background: color, width: `${(sh / 0.35) * 100}%` }} />
                  </div>
                  <span className="mono" style={{ textAlign: 'right' }}>{usd(prize * sh)}</span>
                </div>
              ))}
            </div>
            <p className="sim-seal small mt8">🔬 {t.common.simPrize}</p>
          </section>

          <div className="card league-preview">
            <div className="row between">
              <h3>{name}</h3>
              <span className="chip gold mono">{usd(prize)}</span>
            </div>
            <p className="small mono" style={{ margin: '6px 0 0' }}>{t.sim.lgSummary(picked.length, usd(prize), days)} · {t.sim.lgInvited(invited.length, size)}</p>
            <div className="eyebrow mt8">{t.sim.lgPreview}</div>
            <div className="row mt8" style={{ gap: 16 }}>
              <span className="small">
                {t.sim.lgAvg24} <b className={`mono ${avg((c) => c.change24h) >= 0 ? 'up' : 'down'}`}>{fmtPct(avg((c) => c.change24h))}</b>
              </span>
              <span className="small">
                {t.sim.lgAvg7} <b className={`mono ${avg((c) => c.change7d) >= 0 ? 'up' : 'down'}`}>{fmtPct(avg((c) => c.change7d))}</b>
              </span>
            </div>
            <p className="muted small" style={{ margin: '8px 0 0' }}>{t.sim.lgOpen}</p>
          </div>

          <button className="btn primary block launch-league" disabled={!ready} onClick={launch}>{t.sim.lgLaunch(usd(prize))}</button>
        </div>
      </Sheet>
    </motion.div>
  );
}
