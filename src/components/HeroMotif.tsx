/**
 * Decorative brand motif for the start page: the PIT timeline drawn across
 * the screen — a line that draws itself, nodes that appear one by one, and a
 * "today" marker. Purely decorative (aria-hidden).
 */
const NODES: { x: number; kind: "ink" | "orange" | "light" | "ring" }[] = [
  { x: 90, kind: "ink" },
  { x: 250, kind: "orange" },
  { x: 410, kind: "light" },
  { x: 570, kind: "orange" },
  { x: 870, kind: "ink" },
  { x: 1030, kind: "ink" },
  { x: 1190, kind: "orange" },
  { x: 1350, kind: "ring" },
];

export function HeroMotif() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-[14%] -z-10 h-[180px] w-full"
      viewBox="0 0 1440 180"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="pit-hero-line" gradientUnits="userSpaceOnUse" x1="0" y1="90" x2="1440" y2="90">
          <stop offset="0" stopColor="#f07f22" stopOpacity="0" />
          <stop offset="0.12" stopColor="#f07f22" stopOpacity="0.55" />
          <stop offset="0.88" stopColor="#f07f22" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f07f22" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line className="pit-draw" x1="0" y1="90" x2="1440" y2="90" stroke="url(#pit-hero-line)" strokeWidth="2" />
      {NODES.map((n, i) => (
        <g key={n.x} className="pit-pop" style={{ animationDelay: `${600 + i * 140}ms`, transformOrigin: `${n.x}px 90px` }}>
          {n.kind === "ring" ? (
            <circle cx={n.x} cy={90} r={8} fill="#fff" stroke="#f07f22" strokeWidth="3" />
          ) : (
            <circle
              cx={n.x}
              cy={90}
              r={n.kind === "ink" ? 7 : 6.5}
              fill={n.kind === "ink" ? "#171a20" : n.kind === "orange" ? "#f07f22" : "#f9b27a"}
              opacity={n.kind === "ink" ? 0.85 : 1}
            />
          )}
        </g>
      ))}
      {/* today */}
      <g className="pit-pop" style={{ animationDelay: "1800ms", transformOrigin: "720px 90px" }}>
        <line x1="720" y1="40" x2="720" y2="140" stroke="#171a20" strokeOpacity="0.35" strokeDasharray="3 4" />
        <rect x="714" y="84" width="12" height="12" fill="#171a20" transform="rotate(45 720 90)" />
      </g>
    </svg>
  );
}
