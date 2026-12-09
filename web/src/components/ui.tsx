import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, animate } from 'motion/react';
import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CLUB_COLORS } from '../lib/squad';
import { useI18n } from '../lib/i18n';

/** Número que "rola" até o valor novo. */
export function AnimatedNumber({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const mv = useMotionValue(value);
  const spring = useSpring(mv, { stiffness: 70, damping: 18 });
  const text = useTransform(spring, (v) => format(v));
  useEffect(() => {
    mv.set(value);
  }, [mv, value]);
  return <motion.span className={className}>{text}</motion.span>;
}

/** Dígito de placar que gira quando muda. */
export function FlipDigit({ value }: { value: number }) {
  return (
    <span className="digit" style={{ position: 'relative', display: 'inline-block', overflow: 'hidden', height: '1em' }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: '-100%', opacity: 0, filter: 'blur(4px)' }}
          animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 26 }}
          style={{ display: 'inline-block' }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function Sparkline({ data, up, height = 64 }: { data: number[]; up?: boolean; height?: number }) {
  const id = useId();
  if (data.length < 2) return <div className="skeleton" style={{ height }} />;
  const w = 300;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, height - 4 - ((v - min) / (max - min || 1)) * (height - 8)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const color = (up ?? data.at(-1)! >= data[0]!) ? 'var(--lime)' : 'var(--red)';
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={`${d}L${w},${height}L0,${height}Z`} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: 'easeOut' }}
        style={{ filter: `drop-shadow(0 0 6px ${color})` }}
      />
    </svg>
  );
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  // Portal no <body>: fica acima da navegação, fora do contexto de empilhamento do .app.
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div
            className="sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => info.offset.y > 120 && onClose()}
          >
            <div className="grab" />
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Crest({ club, size = 46 }: { club: string; size?: number }) {
  const name = useI18n().club(club);
  const initials = name
    .split(' ')
    .filter((w) => w.length > 2 || /^[A-Z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
  const c = CLUB_COLORS[club] ?? 'var(--lime)';
  return (
    <div
      className="crest"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `linear-gradient(150deg, ${c}, color-mix(in oklab, ${c} 55%, #000))`,
        clipPath: 'polygon(50% 0, 100% 12%, 100% 60%, 50% 100%, 0 60%, 0 12%)',
        borderRadius: 0,
      }}
    >
      {initials}
    </div>
  );
}

export function Scoreboard({
  home,
  away,
  homeGoals,
  awayGoals,
  top,
  bottom,
  flash,
}: {
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  top?: ReactNode;
  bottom?: ReactNode;
  flash?: string | null;
}) {
  const { club } = useI18n();
  return (
    <div className="scoreboard">
      {top && <div className="row" style={{ justifyContent: 'center', marginBottom: 12 }}>{top}</div>}
      <div className="teams">
        <div className="team">
          <Crest club={home} />
          <div className="tname">{club(home)}</div>
        </div>
        <div className="score">
          <FlipDigit value={homeGoals} />
          <span className="x">×</span>
          <FlipDigit value={awayGoals} />
        </div>
        <div className="team">
          <Crest club={away} />
          <div className="tname">{club(away)}</div>
        </div>
      </div>
      {bottom && <div className="mt12">{bottom}</div>}
      <AnimatePresence>
        {flash && (
          <motion.div
            key={flash}
            className="goal-flash"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 16 }}
          >
            {flash}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Contador que conta de 0 até o valor uma vez (para revelar números grandes). */
export function CountUp({ to, format, duration = 1.4 }: { to: number; format: (v: number) => string; duration?: number }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, format);
  useEffect(() => {
    const c = animate(mv, to, { duration, ease: 'easeOut' });
    return () => c.stop();
  }, [mv, to, duration]);
  return <motion.span>{text}</motion.span>;
}

export const stagger = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};
export const rise = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 260, damping: 24 } },
};

/** Atribuição exigida pelo guia da CoinGecko: texto com link, perto dos dados exibidos. */
export const CG_URL = 'https://www.coingecko.com?utm_source=antibet&utm_medium=referral';
export function CgCredit({ className = 'mt8' }: { className?: string }) {
  return (
    <div className={`cg-credit small muted ${className}`}>
      Data provided by{' '}
      <a href={CG_URL} target="_blank" rel="noopener noreferrer">
        CoinGecko
      </a>
    </div>
  );
}
