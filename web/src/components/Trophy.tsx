/** Troféu em SVG (o emoji 🏆 varia muito entre sistemas). */
export function Trophy({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="tg" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset=".45" stopColor="#ffd166" />
          <stop offset="1" stopColor="#c98a12" />
        </linearGradient>
        <linearGradient id="tb" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#3a2a10" />
          <stop offset="1" stopColor="#1a1206" />
        </linearGradient>
      </defs>
      <path d="M18 8h28v10c0 9-6 16-14 16S18 27 18 18z" fill="url(#tg)" />
      <path d="M18 12H9c0 8 4 13 11 14M46 12h9c0 8-4 13-11 14" fill="none" stroke="url(#tg)" strokeWidth="4" strokeLinecap="round" />
      <rect x="28" y="33" width="8" height="10" rx="2" fill="url(#tg)" />
      <path d="M20 44h24l3 10H17z" fill="url(#tb)" />
      <rect x="24" y="47" width="16" height="3" rx="1.5" fill="#ffd166" opacity=".7" />
      <path d="M24 12c0 7 2 12 6 15" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}
