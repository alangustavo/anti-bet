import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { GameProvider, useGame, type Tab } from './lib/store';
import { RPC } from './lib/solana';
import { LeagueSync } from './components/LeagueSync';
import { ProfileProvider, useProfile } from './lib/profile';
import { haptic, sound } from './lib/fx';
import Home from './screens/Home';
import Squad from './screens/Squad';
import Demo from './screens/Demo';
import Friendly from './screens/Friendly';
import Sponsor from './screens/Sponsor';
import Faq from './screens/Faq';
import { I18nProvider, useI18n } from './lib/i18n';
import { CG_URL } from './components/ui';

const TABS: { id: Tab; ico: string }[] = [
  { id: 'home', ico: '🏟️' },
  { id: 'squad', ico: '📋' },
  { id: 'demo', ico: '⚡' },
  { id: 'friendly', ico: '⚽' },
  { id: 'sponsor', ico: '🤝' },
];

// A Demo abre sem carteira: a temporada simulada só usa dados da CoinGecko. A liquidação na Solana pede login e depósito.
const OPEN_TABS: Tab[] = ['home', 'demo', 'faq'];

function Shell() {
  const { tab, go, toast, notify } = useGame();
  const { t, lang, setLang } = useI18n();
  const profile = useProfile();
  const [muted, setMuted] = useState(sound.muted);
  // Sem login com a carteira só o Início (onde fica o login) e o FAQ ficam abertos.
  const locked = (id: Tab) => !profile.signedIn && !OPEN_TABS.includes(id);
  const open = (id: Tab) => {
    haptic.tap();
    if (locked(id)) {
      notify(t.common.needLogin);
      go('home');
      return;
    }
    go(id);
  };
  const Screen = locked(tab) ? Home : { home: Home, squad: Squad, demo: Demo, friendly: Friendly, sponsor: Sponsor, faq: Faq }[tab];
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
            <span className="dot" /> {t.common.devnet}
          </span>
          <div className="spacer" />
          <div className="lang" role="group" aria-label="Language">
            {(['pt', 'en'] as const).map((l) => (
              <button key={l} className={lang === l ? 'on' : ''} onClick={() => (haptic.tap(), setLang(l))}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <button className="icon-btn" aria-label={muted ? t.common.soundOn : t.common.soundOff} onClick={() => setMuted(sound.toggle())}>
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="icon-btn" aria-label={t.nav.faq} title={t.nav.faq} onClick={() => (haptic.tap(), go('faq'))}>
            ?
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
          Powered by{' '}
          <a href={CG_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ice)' }}>
            CoinGecko API
          </a>
          {' · '}
          <a href="#faq" onClick={(e) => (e.preventDefault(), go('faq'))} style={{ color: 'var(--ice)' }}>
            {t.nav.faq}
          </a>
          {' · '}
          {t.common.footer}
        </footer>
      </div>

      <nav className="nav">
        {TABS.map((it) => (
          <button key={it.id} className={`${tab === it.id ? 'on' : ''}${locked(it.id) ? ' locked' : ''}`} aria-disabled={locked(it.id)} onClick={() => open(it.id)}>
            {tab === it.id && <motion.span layoutId="pill" className="pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="ico">{locked(it.id) ? '🔒' : it.ico}</span>
            {t.nav[it.id]}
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
    <I18nProvider>
    <ConnectionProvider endpoint={RPC}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <ProfileProvider>
            <GameProvider>
              <LeagueSync />
              <Shell />
            </GameProvider>
          </ProfileProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
    </I18nProvider>
  );
}
