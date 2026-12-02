/**
 * Home page artwork (experiment, 2 Dec 2026; replaces the arched sunrise). Frameless so it melts into the
 * hero beside the text: a soft glow with ripples (being heard), a written message and a spoken one (the
 * two ways to share), and a dotted trail to a tick (following the docket). Decorative only (aria-hidden).
 * Drawn in the existing Nivara palette: petrol tints, the marigold accent, surface white.
 */
function Sprig({ x, y, rotate, flip = false, scale = 1, opacity = 1 }: { x: number; y: number; rotate: number; flip?: boolean; scale?: number; opacity?: number }) {
  const leaves = [
    { t: 0.18, a: -38 },
    { t: 0.32, a: 40 },
    { t: 0.46, a: -40 },
    { t: 0.6, a: 42 },
    { t: 0.74, a: -42 },
    { t: 0.88, a: 38 },
  ];
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${flip ? -scale : scale} ${scale})`} opacity={opacity}>
      <path d="M0 0 C 6 -40, 2 -80, 12 -120" stroke="var(--brand)" strokeOpacity="0.55" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {leaves.map((l, i) => {
        const py = -120 * l.t;
        const px = 12 * l.t * l.t;
        return (
          <ellipse
            key={i}
            cx={px + (l.a > 0 ? 9 : -9)}
            cy={py}
            rx="10"
            ry="4.6"
            transform={`rotate(${l.a} ${px} ${py})`}
            fill="var(--brand)"
            fillOpacity={0.35 + (i % 3) * 0.15}
          />
        );
      })}
      <ellipse cx="14" cy="-128" rx="9" ry="4.4" transform="rotate(-70 12 -120)" fill="var(--brand)" fillOpacity="0.6" />
    </g>
  );
}

export function HeroArt({ className = "h-auto w-full" }: { className?: string }) {
  const cx = 250;
  const cy = 235;
  const wave = [14, 26, 40, 30, 46, 34, 22, 38, 28, 16, 24, 12];
  return (
    <svg viewBox="0 0 500 470" className={className} aria-hidden focusable="false">
      <defs>
        <radialGradient id="nv-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="var(--brand-soft)" stopOpacity="1" />
          <stop offset="0.6" stopColor="var(--brand-soft)" stopOpacity="0.7" />
          <stop offset="1" stopColor="var(--brand-soft)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nv-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="var(--marigold)" stopOpacity="0.9" />
          <stop offset="0.5" stopColor="var(--marigold)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--marigold)" stopOpacity="0" />
        </radialGradient>
        <filter id="nv-lift" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="var(--brand-deep)" floodOpacity="0.12" />
        </filter>
      </defs>

      {/* soft glow, no edge, so the art blends into the hero */}
      <circle cx={cx} cy={cy} r="235" fill="url(#nv-glow)" />
      <circle cx="372" cy="104" r="62" fill="url(#nv-sun)" />
      <circle cx="372" cy="104" r="15" fill="var(--marigold)" fillOpacity="0.9" />

      {/* ripples: being heard */}
      {[82, 122, 162, 202].map((r, i) => (
        <circle key={r} cx={cx} cy={cy} r={r} fill="none" stroke="var(--brand)" strokeOpacity={0.22 - i * 0.045} strokeWidth="1.4" strokeDasharray={i > 1 ? "2 7" : undefined} strokeLinecap="round" />
      ))}

      {/* written message */}
      <g filter="url(#nv-lift)">
        <path d="M118 128 h204 a26 26 0 0 1 26 26 v70 a26 26 0 0 1 -26 26 h-150 l-30 26 v-26 h-24 a26 26 0 0 1 -26 -26 v-70 a26 26 0 0 1 26 -26 Z" fill="var(--surface)" />
      </g>
      <rect x="122" y="156" width="150" height="10" rx="5" fill="var(--brand)" fillOpacity="0.55" />
      <rect x="122" y="178" width="190" height="10" rx="5" fill="var(--brand)" fillOpacity="0.25" />
      <rect x="122" y="200" width="120" height="10" rx="5" fill="var(--brand)" fillOpacity="0.25" />
      <rect x="252" y="200" width="44" height="10" rx="5" fill="var(--marigold)" fillOpacity="0.7" />

      {/* spoken message */}
      <g filter="url(#nv-lift)">
        <path d="M238 272 h168 a24 24 0 0 1 24 24 v40 a24 24 0 0 1 -24 24 h-20 v24 l-28 -24 h-120 a24 24 0 0 1 -24 -24 v-40 a24 24 0 0 1 24 -24 Z" fill="var(--brand)" />
      </g>
      <circle cx="252" cy="316" r="14" fill="var(--surface)" fillOpacity="0.18" />
      <rect x="248.5" y="306" width="7" height="13" rx="3.5" fill="var(--surface)" />
      <path d="M245 316 a7 7 0 0 0 14 0 M252 323 v4" stroke="var(--surface)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {wave.map((h, i) => (
        <rect key={i} x={280 + i * 10.5} y={316 - h / 2} width="5" height={h} rx="2.5" fill="var(--surface)" fillOpacity={i % 4 === 0 ? 1 : 0.75} />
      ))}

      {/* trail to a tick: follow every step */}
      <path d="M210 296 C 160 300, 120 330, 112 372" stroke="var(--brand)" strokeOpacity="0.5" strokeWidth="2.4" strokeDasharray="1 9" strokeLinecap="round" fill="none" />
      <g filter="url(#nv-lift)">
        <circle cx="108" cy="396" r="24" fill="var(--surface)" />
      </g>
      <circle cx="108" cy="396" r="17" fill="var(--brand-soft)" />
      <path d="M99 396 l6 6 l12 -12" stroke="var(--brand)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />

      {/* leaves */}
      <Sprig x={448} y={448} rotate={28} flip scale={1.05} opacity={0.9} />
      <Sprig x={426} y={456} rotate={6} flip scale={0.7} opacity={0.75} />
      <Sprig x={64} y={110} rotate={-150} scale={0.75} opacity={0.7} />
    </svg>
  );
}
