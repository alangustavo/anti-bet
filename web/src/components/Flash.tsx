// Liga Relâmpago (patrocinada): 00:00 → 06:00 UTC, 6 rodadas de 1h, ranking de rentabilidade.
// Preços reais da CoinGecko (série de 5 min das últimas 24h), lidos no fechamento de cada hora.
// A regra da trava é a do jogo: a carteira salva até 00:00 UTC joga a Relâmpago daquele dia.
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { flashLeagueWindow, returnRanking, rng, roundForLineup, sponsoredPrizeSplit, type PortfolioEntry, type PriceSeries } from '@engine';
import { useGame } from '../lib/store';
import { useI18n, type Lang } from '../lib/i18n';
import { cg } from '../lib/market';
import { fmtPct, USER_CLUB } from '../lib/squad';
import { haptic } from '../lib/fx';
import { CgCredit, Crest, rise } from './ui';

const POOL_SIZE = 10;
const PICKS = 4;
const RIVALS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'];
const PRIZE_CENTS = 25_000; // US$ 250 do patrocinador da demo
const KEY = 'antibet:flash:v1';
const STABLE = /^(usdt|usdc|dai|fdusd|usde|usds|pyusd|tusd|busd|usd1)$|_/i;

interface Entry {
  picks: string[];
  savedAt: number;
  /** Carteira já travada para um dia: trocar depois da trava não muda a liga em andamento. */
  keep?: { day: string; picks: string[] };
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const hhmm = (ms: number) => {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

const TXT: Record<Lang, Record<string, string>> = {
  pt: {
    eyebrow: '⚡ Liga Relâmpago · patrocinada',
    title: 'Top 10 · 00:00 → 06:00 UTC',
    lead: '6 rodadas de 1 hora com preços reais. Vence a carteira mais rentável; desempate pela menor queda.',
    live: 'Ao vivo',
    final: 'Encerrada',
    round: 'Rodada',
    firstClose: 'A 1ª rodada fecha à 01:00 UTC.',
    nextUpdate: 'Próxima atualização',
    prize: 'Prêmio do patrocinador',
    split: '70% pódio · 20% plataforma · 10% Mundial',
    you: 'Você',
    preview: 'Prévia, fora da tabela',
    yourTitle: 'Sua carteira',
    pickHint: `Escolha ${PICKS} moedas (pesos iguais).`,
    save: 'Salvar carteira',
    savedToday: 'Você está na Relâmpago de hoje.',
    savedNext: 'Salva depois da trava: sua carteira joga a Relâmpago de amanhã.',
    lockIn: 'Próxima trava (00:00 UTC) em',
    loading: 'Buscando preços de hora em hora na CoinGecko…',
    sponsor: 'Patrocinador: Demo Capital',
    simPrize: 'Prêmio simulado nesta tela. A liquidação na Solana já roda pela Demo, e o contrato de ligas patrocinadas (settle_sponsored) já paga o 70/20/10 na devnet; ligar esta tela a ele é o próximo passo.',
  },
  en: {
    eyebrow: '⚡ Flash League · sponsored',
    title: 'Top 10 · 00:00 → 06:00 UTC',
    lead: '6 one-hour rounds on real prices. The most profitable portfolio wins; tiebreak by smallest drawdown.',
    live: 'Live',
    final: 'Final',
    round: 'Round',
    firstClose: 'Round 1 closes at 01:00 UTC.',
    nextUpdate: 'Next update',
    prize: 'Sponsor prize',
    split: '70% podium · 20% platform · 10% World Cup',
    you: 'You',
    preview: 'Preview, off the table',
    yourTitle: 'Your portfolio',
    pickHint: `Pick ${PICKS} coins (equal weights).`,
    save: 'Save portfolio',
    savedToday: 'You are in today’s Flash League.',
    savedNext: 'Saved after the lock: your portfolio plays tomorrow’s Flash League.',
    lockIn: 'Next lock (00:00 UTC) in',
    loading: 'Fetching hourly prices from CoinGecko…',
    sponsor: 'Sponsor: Demo Capital',
    simPrize: 'Prize simulated on this screen. On-chain settlement already runs in the Demo, and the sponsored-league contract (settle_sponsored) already pays the 70/20/10 on devnet; wiring this screen to it is the next step.',
  },
};

const equal = (ids: string[]): Record<string, number> => Object.fromEntries(ids.map((id) => [id, 1 / ids.length]));

/** Carteira de um rival: 4 das 10 moedas, sorteadas pela data e pelo técnico (travada à 00:00). */
function rivalPicks(id: string, day: string, pool: string[]): string[] {
  const r = rng(`flash:${day}:${id}`);
  return [...pool].sort((a, b) => a.localeCompare(b)).map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, PICKS).map(([, x]) => x);
}

/** Preço no fechamento de cada hora: último ponto da série até aquele instante. */
function hourly(series: [number, number][], marks: number[], now: number): number[] {
  const out: number[] = [];
  for (const m of marks) {
    if (m > now) break;
    let p: number | undefined;
    for (const [t, v] of series) {
      if (t <= m) p = v;
      else break;
    }
    if (p === undefined) break;
    out.push(p);
  }
  return out;
}

const chartCache = new Map<string, { at: number; data: [number, number][] }>();

function useHourlyPrices(ids: string[], marks: number[], now: number): PriceSeries | null {
  const [prices, setPrices] = useState<PriceSeries | null>(null);
  const minute = Math.floor(now / 60_000);
  const key = ids.join(',');
  useEffect(() => {
    if (!ids.length) return;
    let alive = true;
    Promise.all(
      ids.map(async (id) => {
        const hit = chartCache.get(id);
        if (hit && Date.now() - hit.at < 5 * 60_000) return [id, hit.data] as const;
        const r = await cg<{ prices: [number, number][] }>('market_chart', { id });
        chartCache.set(id, { at: Date.now(), data: r.prices });
        return [id, r.prices] as const;
      }),
    )
      .then((list) => alive && setPrices(Object.fromEntries(list.map(([id, s]) => [id, hourly(s, marks, Date.now())]))))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // Atualiza a cada 5 min (cache) enquanto a tela está aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, Math.floor(minute / 5)]);
  return prices;
}

export function FlashLeague() {
  const { assets } = useGame();
  const { t, lang } = useI18n();
  const L = TXT[lang];
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const win = useMemo(() => flashLeagueWindow(new Date(now)), [Math.floor(now / 86_400_000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = dayKey(win.start);
  const marks = useMemo(() => [win.start.getTime(), ...win.closes.map((d) => d.getTime())], [win]);
  const pool = useMemo(
    () => [...assets].filter((a) => !STABLE.test(a.symbol)).sort((a, b) => b.mcap - a.mcap).slice(0, POOL_SIZE),
    [assets],
  );
  const poolIds = pool.map((a) => a.id);
  const prices = useHourlyPrices(poolIds, marks, now);

  const [entry, setEntry] = useState<Entry | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Entry | null;
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState<string[]>(() => entry?.picks ?? []);
  const entryDay = entry ? dayKey(roundForLineup(new Date(entry.savedAt)).playsOn) : null;
  // A carteira salva antes da trava de hoje (00:00 UTC) joga hoje e nos dias seguintes.
  const todayPicks = entry ? (entry.keep?.day === day ? entry.keep.picks : entryDay! <= day ? entry.picks : null) : null;
  const playsToday = !!todayPicks && todayPicks.every((p) => poolIds.includes(p));

  const rounds = prices ? Math.max(0, Math.min(...poolIds.map((id) => prices[id]?.length ?? 0)) - 1) : 0;
  const done = now >= win.end.getTime() && rounds >= win.closes.length;

  const entries: PortfolioEntry[] = useMemo(() => {
    const list = RIVALS.map((id) => ({ id, weights: equal(rivalPicks(id, day, poolIds)) }));
    if (playsToday) list.push({ id: USER_CLUB, weights: equal(todayPicks!) });
    return list;
  }, [day, poolIds.join(','), playsToday, todayPicks?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const table = prices && rounds > 0 ? returnRanking(entries, prices, rounds) : null;
  const ghost =
    prices && rounds > 0 && !playsToday && draft.length === PICKS ? returnRanking([{ id: USER_CLUB, weights: equal(draft) }], prices, rounds)[0] : null;
  const split = sponsoredPrizeSplit(PRIZE_CENTS, 3);
  const sym = (id: string) => pool.find((a) => a.id === id)?.symbol.toUpperCase() ?? id;
  const name = (id: string) => (id === USER_CLUB ? L.you : t.clubs[id as keyof typeof t.clubs] ?? id);
  const nextLock = win.start.getTime() + 86_400_000;

  const toggle = (id: string) => {
    haptic.tap();
    setDraft((d) => (d.includes(id) ? d.filter((x) => x !== id) : d.length < PICKS ? [...d, id] : d));
  };
  const save = () => {
    haptic.goal();
    const e: Entry = { picks: draft, savedAt: Date.now(), ...(playsToday ? { keep: { day, picks: todayPicks! } } : {}) };
    localStorage.setItem(KEY, JSON.stringify(e));
    setEntry(e);
  };

  return (
    <motion.div variants={rise} className="card flash-league" data-rounds={rounds}>
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        <div className="eyebrow lime">{L.eyebrow}</div>
        <div className="spacer" />
        <span className={`chip ${done ? '' : 'lime'}`}>
          {!done && <span className="dot" />} {done ? L.final : L.live}
        </span>
      </div>
      <h3 className="mt8">{L.title}</h3>
      <p className="muted small" style={{ margin: '4px 0 0' }}>{L.lead}</p>

      <div className="flash-rounds mt12">
        {win.closes.map((c, i) => (
          <span key={i} className={`flash-round ${i < rounds ? 'on' : ''}`}>
            {String(c.getUTCHours()).padStart(2, '0')}h
          </span>
        ))}
      </div>
      <p className="small mono muted" style={{ margin: '6px 0 0' }}>
        {L.round} {rounds}/{win.closes.length}
        {!done && rounds < win.closes.length && ` · ${L.nextUpdate} ${String(rounds + 1).padStart(2, '0')}:00 UTC`}
      </p>

      {!prices ? (
        <p className="small muted mt12">{L.loading}</p>
      ) : !table ? (
        <p className="small mt12">{L.firstClose}</p>
      ) : (
        <div className="stack mt12" style={{ gap: 6 }}>
          {table.map((r) => (
            <div key={r.id} className={`flash-row ${r.id === USER_CLUB ? 'me' : ''}`}>
              <b className="mono" style={{ width: 18 }}>{r.rank}</b>
              <Crest club={r.id} size={26} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="small" style={{ fontWeight: 650 }}>{name(r.id)}</div>
                <div className="small muted mono" style={{ fontSize: 10.5 }}>{Object.keys(entries.find((e) => e.id === r.id)!.weights).map(sym).join(' · ')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={`mono small ${r.ret >= 0 ? 'up' : 'down'}`}>{fmtPct(r.ret)}</div>
                {done && r.rank <= 3 && <div className="small mono" style={{ fontSize: 10.5 }}>🏆 {money(split.podium[r.rank - 1]!)}</div>}
              </div>
            </div>
          ))}
          {ghost && (
            <div className="flash-row ghost">
              <b className="mono" style={{ width: 18 }}>–</b>
              <Crest club={USER_CLUB} size={26} />
              <div style={{ flex: 1 }}>
                <div className="small" style={{ fontWeight: 650 }}>{L.you}</div>
                <div className="small muted" style={{ fontSize: 10.5 }}>{L.preview}</div>
              </div>
              <div className={`mono small ${ghost.ret >= 0 ? 'up' : 'down'}`}>{fmtPct(ghost.ret)}</div>
            </div>
          )}
        </div>
      )}

      <div className="tip mt12">
        <span>🏆</span>
        <span className="small">
          <b>{L.prize}: {money(PRIZE_CENTS)}</b> · {L.split} · {L.sponsor}
        </span>
      </div>
      <p className="sim-seal small mt8">🔬 {L.simPrize}</p>

      <div className="mt12">
        <div className="eyebrow">{L.yourTitle}</div>
        <p className="muted small" style={{ margin: '4px 0 8px' }}>{L.pickHint}</p>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {pool.map((a) => (
            <button key={a.id} className={`chip flash-coin ${draft.includes(a.id) ? 'lime' : ''}`} onClick={() => toggle(a.id)}>
              {a.symbol.toUpperCase()}
            </button>
          ))}
        </div>
        <button className="btn primary block mt12 flash-save" disabled={draft.length !== PICKS} onClick={save}>
          {L.save}
        </button>
        {entry && <p className="small" style={{ margin: '8px 0 0' }}>{entryDay! > day ? L.savedNext : L.savedToday}</p>}
        {entry && playsToday && entryDay! > day && <p className="small" style={{ margin: '4px 0 0' }}>{L.savedToday}</p>}
        <p className="small muted mono" style={{ margin: '4px 0 0' }}>{L.lockIn} {hhmm(nextLock - now)}</p>
      </div>
      <CgCredit />
    </motion.div>
  );
}
