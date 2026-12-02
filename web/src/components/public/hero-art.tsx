/**
 * Home page artwork (2 Dec 2026, after Anushka's reference): an arched window onto a calm sunrise over
 * hills, with leaves around it. Decorative only (aria-hidden). Drawn in the existing Nivara palette:
 * petrol tints for hills and leaves, the marigold sun, paper and surface for the light.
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
  // Arch: 300 wide, 400 tall, round top.
  const arch = "M40 440 V190 A150 150 0 0 1 340 190 V440 Z";
  return (
    <svg viewBox="0 0 400 470" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="nv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--brand-soft)" />
          <stop offset="0.55" stopColor="var(--surface)" />
          <stop offset="0.78" stopColor="var(--marigold)" stopOpacity="0.35" />
        </linearGradient>
        <radialGradient id="nv-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="var(--marigold)" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="var(--marigold)" stopOpacity="0.45" />
          <stop offset="1" stopColor="var(--marigold)" stopOpacity="0" />
        </radialGradient>
        <clipPath id="nv-arch">
          <path d={arch} />
        </clipPath>
      </defs>

      {/* soft arches behind */}
      <path d="M8 440 V220 A120 120 0 0 1 248 220 V440 Z" fill="var(--brand-soft)" opacity="0.7" />
      <path d="M190 440 V240 A105 105 0 0 1 400 240 V440 Z" fill="var(--brand-soft)" opacity="0.55" />

      {/* the window */}
      <g clipPath="url(#nv-arch)">
        <rect x="0" y="0" width="400" height="470" fill="url(#nv-sky)" />
        <circle cx="200" cy="318" r="70" fill="url(#nv-sun)" />
        <circle cx="200" cy="318" r="20" fill="var(--marigold)" fillOpacity="0.9" />
        {/* hills, far to near */}
        <path d="M40 330 C 90 296, 130 300, 170 318 S 250 292, 300 306 S 340 300, 360 296 V470 H40 Z" fill="var(--brand)" fillOpacity="0.16" />
        <path d="M40 352 C 80 330, 120 332, 160 346 S 230 334, 270 342 S 330 326, 360 330 V470 H40 Z" fill="var(--brand)" fillOpacity="0.26" />
        <path d="M40 380 C 100 360, 150 366, 200 378 S 290 360, 360 368 V470 H40 Z" fill="var(--brand)" fillOpacity="0.4" />
        {/* a path winding toward the sun */}
        <path d="M196 470 C 176 440, 236 420, 206 398 S 190 384, 200 378" stroke="var(--surface)" strokeOpacity="0.85" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d="M40 420 C 110 400, 170 410, 220 420 S 320 404, 360 410 V470 H40 Z" fill="var(--brand-deep)" fillOpacity="0.55" />
        {/* birds */}
        <path d="M120 230 q6 -6 12 0 q6 -6 12 0" stroke="var(--brand-deep)" strokeOpacity="0.5" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M150 210 q5 -5 10 0 q5 -5 10 0" stroke="var(--brand-deep)" strokeOpacity="0.4" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </g>
      <path d={arch} fill="none" stroke="var(--surface)" strokeWidth="6" />

      {/* ground and leaves */}
      <ellipse cx="200" cy="452" rx="210" ry="26" fill="var(--paper)" />
      <Sprig x={50} y={452} rotate={-32} scale={1.1} />
      <Sprig x={74} y={458} rotate={-8} scale={0.75} opacity={0.8} />
      <Sprig x={350} y={452} rotate={32} flip scale={1.15} />
      <Sprig x={326} y={460} rotate={8} flip scale={0.7} opacity={0.8} />
      <Sprig x={392} y={92} rotate={-118} scale={0.9} opacity={0.85} />
    </svg>
  );
}
