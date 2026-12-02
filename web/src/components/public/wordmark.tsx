/**
 * The Nivara wordmark: a lotus mark with the name set in the display face. Petrol on light surfaces,
 * marigold on dark ones. Sizes: md (staff bar, footer, mobile navbar), lg (login), xl (public top bar).
 */
/** One rounded petal standing on the base point (20, 26). */
const PETAL = "M20 5 Q 26.5 11 24.5 19.5 Q 23 24.5 20 26 Q 17 24.5 15.5 19.5 Q 13.5 11 20 5 Z";

export function Wordmark({ tone = "dark", size = "md" }: { tone?: "dark" | "light"; size?: "md" | "lg" | "xl" }) {
  const mark = { md: "size-8", lg: "size-10", xl: "size-11" }[size];
  const text = { md: "text-xl", lg: "text-2xl", xl: "text-[2.1rem] leading-none" }[size];
  const main = tone === "light" ? "var(--marigold)" : "var(--brand)";
  const side = tone === "light" ? "var(--marigold-deep)" : "var(--brand-deep)";
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 40 32" className={mark} aria-hidden focusable="false">
        {[
          { r: -62, o: 0.45, s: 0.78 },
          { r: 62, o: 0.45, s: 0.78 },
          { r: -30, o: 0.7, s: 0.92 },
          { r: 30, o: 0.7, s: 0.92 },
          { r: 0, o: 1, s: 1 },
        ].map((p) => (
          <path
            key={p.r}
            d={PETAL}
            fill={p.r === 0 ? main : side}
            fillOpacity={p.o}
            transform={`rotate(${p.r} 20 26) translate(20 26) scale(${p.s}) translate(-20 -26)`}
          />
        ))}
        <path d="M7 29.5 Q 20 26.5 33 29.5" stroke={main} strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </svg>
      <span className={`display font-semibold ${text} ${tone === "light" ? "text-white" : "text-ink"}`}>Nivara</span>
    </span>
  );
}
