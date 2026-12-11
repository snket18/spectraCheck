import { useState } from "react";

const PROFILES = {
  pure: {
    label: "Pure Milk",
    tag: "Balanced blue onset",
    color: "#15803D",
    path: "M 20 34 C 55 24, 95 44, 145 64 C 175 76, 198 112, 212 118 C 228 114, 244 62, 268 58 C 296 54, 330 78, 360 92",
    peak: { x: 46, y: 29, label: "P1 · 425 nm" },
  },
  water: {
    label: "Water 50%",
    tag: "Elevated red hump",
    color: "#B45309",
    path: "M 20 42 C 55 58, 95 72, 145 78 C 175 82, 196 108, 212 112 C 232 104, 256 44, 286 40 C 314 38, 338 66, 360 84",
    peak: { x: 284, y: 40, label: "P1 · 610 nm" },
  },
  starch: {
    label: "Starch",
    tag: "Broad central dome",
    color: "#B91C1C",
    path: "M 20 116 C 60 88, 108 54, 168 48 C 208 46, 238 82, 266 96 C 288 102, 304 82, 322 86 C 338 92, 350 112, 360 122",
    peak: { x: 168, y: 48, label: "P1 · 520 nm" },
  },
};

export default function HeroSpectrumCard() {
  const [active, setActive] = useState("pure");
  const cur = PROFILES[active];

  return (
    <div className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md p-4 sm:p-5 shadow-[0_6px_24px_rgba(22,48,43,0.06)]">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B675E] num">
          Reference Signatures
        </span>
        <div className="inline-flex gap-1 bg-[#F4F0E8] p-0.5 rounded border border-[#E6DFD2]">
          {Object.entries(PROFILES).map(([key, item]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActive(key)}
              className={`px-2 py-0.5 text-[11px] rounded-sm transition-colors ${
                active === key
                  ? "bg-[#16302B] text-[#F4F0E8] font-medium"
                  : "text-[#55635E] hover:text-[#16302B]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SVG Plot */}
      <div className="mt-3">
        <svg viewBox="0 0 380 165" className="w-full h-auto block">
          {/* Subtle grid */}
          {[35, 65, 95, 125].map((y) => (
            <line key={y} x1="20" x2="360" y1={y} y2={y} stroke="#EFECE6" strokeWidth="1" />
          ))}
          {[20, 105, 190, 275, 360].map((x) => (
            <line key={x} x1={x} x2={x} y1="18" y2="132" stroke="#EFECE6" strokeWidth="1" />
          ))}

          {/* Inactive ghost curves */}
          {Object.entries(PROFILES).map(([key, item]) =>
            key === active ? null : (
              <path
                key={key}
                d={item.path}
                fill="none"
                stroke="#D6D0C4"
                strokeWidth="1.25"
                strokeDasharray="3 3"
              />
            ),
          )}

          {/* Active curve */}
          <path
            d={cur.path}
            fill="none"
            stroke="#16302B"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Peak marker */}
          <line
            x1={cur.peak.x}
            x2={cur.peak.x}
            y1="18"
            y2="132"
            stroke={cur.color}
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity="0.6"
          />
          <circle cx={cur.peak.x} cy={cur.peak.y} r="3.5" fill={cur.color} />
          <text
            x={Math.min(282, cur.peak.x + 8)}
            y={Math.max(28, cur.peak.y - 6)}
            fontSize="9.5"
            fill="#16302B"
            className="num"
          >
            {cur.peak.label}
          </text>

          {/* Visible spectrum bar */}
          <defs>
            <linearGradient id="heroVisSpec" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#4338CA" />
              <stop offset="25%" stopColor="#2563EB" />
              <stop offset="50%" stopColor="#15803D" />
              <stop offset="75%" stopColor="#CA8A04" />
              <stop offset="100%" stopColor="#B91C1C" />
            </linearGradient>
          </defs>
          <rect x="20" y="136" width="340" height="7" rx="1.5" fill="url(#heroVisSpec)" opacity="0.88" />

          {/* Wavelength ticks */}
          <text x="20" y="157" fontSize="9" fill="#7A7467" className="num">400 nm</text>
          <text x="190" y="157" textAnchor="middle" fontSize="9" fill="#7A7467" className="num">550 nm</text>
          <text x="360" y="157" textAnchor="end" fontSize="9" fill="#7A7467" className="num">700 nm</text>
        </svg>
      </div>

      {/* Caption */}
      <div className="mt-2 pt-2.5 border-t border-[#EFECE6] flex items-center justify-between text-xs">
        <span className="font-medium text-[#16302B]">{cur.label}</span>
        <span className="text-[#6B675E]">{cur.tag}</span>
      </div>
    </div>
  );
}
