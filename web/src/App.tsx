import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { GameProvider, useGame, type Tab } from './lib/store';
import { RPC } from './lib/solana';
import { haptic, sound } from './lib/fx';
import Home from './screens/Home';
import Squad from './screens/Squad';
import Demo from './screens/Demo';
import Friendly from './screens/Friendly';

const TABS: { id: Tab; label: string; ico: string }[] = [
  { id: 'home', label: 'Início', ico: '🏟️' },
  { id: 'squad', label: 'Elenco', ico: '📋' },
  { id: 'demo', label: 'Demo', ico: '⚡' },
  { id: 'friendly', label: 'Amistoso', ico: '⚽' },
];

function Shell() {
  const { tab, go, toast } = useGame();
  const [muted, setMuted] = useState(sound.muted);
  const Screen = { home: Home, squad: Squad, demo: Demo, friendly: Friendly }[tab];
  return (
    <>
      <div className="stadium">
        <div className="beam l" />
        <div className="beam r" />
      </div>
      <div className="grain" />
      <div className="app">
        <header className="topbar">
          <button className="brand" onClick={() => go('home')}>
            <span className="ball">⚽</span>
            <span>Anti<em>-</em>Bet</span>
          </button>
          <span className="chip lime" style={{ fontSize: 10.5 }}>
            <span className="dot" /> devnet
          </span>
          <div className="spacer" />
          <button className="icon-btn" aria-label={muted ? 'Ligar som' : 'Desligar som'} onClick={() => setMuted(sound.toggle())}>
            {muted ? '🔇' : '🔊'}
          </button>
          <WalletMultiButton />
        </header>

        <AnimatePresence mode="wait">
          <motion.main
            key={tab}
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
          >
            <Screen />
          </motion.main>
        </AnimatePresence>

        <footer className="center small muted mt24">
          Dados de mercado: CoinGecko Analyst API · Cofres: Solana (Anchor) · Feito para o hackathon Long Tail
        </footer>
      </div>

      <nav className="nav">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => (haptic.tap(), go(t.id))}>
            {tab === t.id && <motion.span layoutId="pill" className="pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="ico">{t.ico}</span>
            {t.label}
          </button>
        ))}
      </nav>

      <AnimatePresence>
        {toast && (
          <motion.div className="toast" initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <ConnectionProvider endpoint={RPC}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <GameProvider>
            <Shell />
          </GameProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
