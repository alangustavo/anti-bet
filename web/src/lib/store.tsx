import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { validateLineup, type Lineup, type SeasonRound } from '@engine';
import { loadUniverse, type Asset } from './market';
import { autoLineup, loadLineup, saveLineup } from './squad';

export type Tab = 'home' | 'squad' | 'demo' | 'friendly' | 'sponsor';

/** Última temporada do Modo Demo: vira o histórico dos técnicos na tela de patrocínio. */
export interface SeasonRecord {
  rounds: SeasonRound[];
  lineups: Record<string, Lineup>;
}

interface Game {
  assets: Asset[];
  byId: Map<string, Asset>;
  loading: boolean;
  error: string | null;
  lineup: Lineup | null;
  setLineup: (l: Lineup) => void;
  reroll: () => void;
  tab: Tab;
  go: (t: Tab) => void;
  toast: string | null;
  notify: (msg: string) => void;
  lastSeason: SeasonRecord | null;
  setLastSeason: (s: SeasonRecord) => void;
}

const Ctx = createContext<Game | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lineup, setLineupState] = useState<Lineup | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [toast, setToast] = useState<string | null>(null);
  const [lastSeason, setLastSeason] = useState<SeasonRecord | null>(null);

  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  useEffect(() => {
    loadUniverse()
      .then((list) => {
        setAssets(list);
        const map = new Map(list.map((a) => [a.id, a]));
        const prices = Object.fromEntries(list.map((a) => [a.id, a.price]));
        const saved = loadLineup();
        // Escalação salva só vale se todos os ativos ainda estão no mercado e ela é válida.
        const ok = saved && saved.picks.every((p) => map.has(p.assetId)) && validateLineup(saved, 'D', prices).length === 0;
        setLineupState(ok ? saved : autoLineup(list, 'D', 'primeira-escalacao'));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  const setLineup = useCallback((l: Lineup) => {
    setLineupState(l);
    saveLineup(l);
  }, []);

  const reroll = useCallback(() => {
    if (assets.length) setLineup(autoLineup(assets));
  }, [assets, setLineup]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  }, []);

  const go = useCallback((t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <Ctx.Provider value={{ assets, byId, loading, error, lineup, setLineup, reroll, tab, go, toast, notify, lastSeason, setLastSeason }}>
      {children}
    </Ctx.Provider>
  );
}

export function useGame(): Game {
  const g = useContext(Ctx);
  if (!g) throw new Error('useGame fora do GameProvider');
  return g;
}
