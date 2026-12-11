import { useState } from "react";

export default function SpectrumPlot({
  points = [],
  peaks = [],
  showRgb = false,
  pureBaseline = [],
  showBaseline = false,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!points.length) return null;

  const width = 760;
  const curveHeight = 200;
  const barHeight = 24;
  const histHeight = 96;
  const pad = { left: 48, right: 18, top: 22, bottom: 26 };
  const plotW = width - pad.left - pad.right;

  const maxVal = Math.max(
    0.8,
    ...points.map((p) => Math.max(p.smoothed, p.intensity)),
  );
  const yMax = Math.ceil(maxVal * 10) / 10;

  const xAt = (idx) => pad.left + (idx / (points.length - 1)) * plotW;
  const yCurve = (val) =>
    pad.top + curveHeight - (Math.max(0, val) / yMax) * curveHeight;

  const toPath = (key) =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yCurve(p[key]).toFixed(1)}`)
      .join(" ");

  const sampleMax = Math.max(0.01, ...points.map((p) => p.smoothed));
  const baselinePath =
    showBaseline && pureBaseline.length === points.length
      ? pureBaseline
          .map(
            (b, i) =>
              `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yCurve(b.normalized * sampleMax).toFixed(1)}`,
          )
          .join(" ")
      : "";

  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];
  const wlTicks = [400, 450, 500, 550, 600, 650, 700];

  const barY = pad.top + curveHeight + 18;
  const histY = barY + barHeight + 14;
  const totalHeight = histY + histHeight + pad.bottom;
  const binW = plotW / points.length;

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  const updateIndexFromClientX = (clientX, rect) => {
    const relX = ((clientX - rect.left) / rect.width) * width;
    const norm = (relX - pad.left) / plotW;
    if (norm < 0 || norm > 1) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.min(
      points.length - 1,
      Math.max(0, Math.round(norm * (points.length - 1))),
    );
    setHoverIdx(idx);
  };

  const handleMouseMove = (e) => {
    updateIndexFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handleTouch = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    updateIndexFromClientX(touch.clientX, e.currentTarget.getBoundingClientRect());
  };

  return (
    <div className="w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2 text-xs text-zinc-500">
        <span>Camera response (R+G+B, a.u.) · 400–700 nm</span>
        {hovered ? (
          <span className="num text-zinc-900">
            {hovered.wavelength} nm · {hovered.smoothed.toFixed(3)} a.u. · R{" "}
            {hovered.r.toFixed(2)} G {hovered.g.toFixed(2)} B {hovered.b.toFixed(2)}
          </span>
        ) : (
          <span className="text-zinc-400">Touch or hover curve to inspect</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${totalHeight}`}
        className="w-full h-auto select-none touch-none bg-white border border-zinc-200 rounded"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        onTouchStart={handleTouch}
        onTouchMove={handleTouch}
        onTouchEnd={() => setHoverIdx(null)}
      >
        {/* Horizontal gridlines & Y labels */}
        {yTicks.map((t, i) => {
          const y = yCurve(t);
          return (
            <g key={i}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y}
                y2={y}
                stroke="#F4F4F5"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#71717A"
                className="num"
              >
                {t.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Vertical wavelength gridlines */}
        {wlTicks.map((wl) => {
          const x = pad.left + ((wl - 400) / 300) * plotW;
          return (
            <line
              key={wl}
              x1={x}
              x2={x}
              y1={pad.top}
              y2={pad.top + curveHeight}
              stroke="#F4F4F5"
              strokeWidth="1"
            />
          );
        })}

        {/* Optional RGB channel curves */}
        {showRgb && (
          <>
            <path d={toPath("r")} fill="none" stroke="#DC2626" strokeWidth="1.25" opacity="0.75" />
            <path d={toPath("g")} fill="none" stroke="#16A34A" strokeWidth="1.25" opacity="0.75" />
            <path d={toPath("b")} fill="none" stroke="#2563EB" strokeWidth="1.25" opacity="0.75" />
          </>
        )}

        {/* Raw R+G+B faint trace */}
        <path
          d={toPath("intensity")}
          fill="none"
          stroke="#CBD5E1"
          strokeWidth="1"
        />

        {/* Optional Pure Milk baseline overlay */}
        {baselinePath && (
          <path
            d={baselinePath}
            fill="none"
            stroke="#059669"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.8"
          />
        )}

        {/* Smoothed R+G+B primary curve */}
        <path
          d={toPath("smoothed")}
          fill="none"
          stroke="#0F172A"
          strokeWidth="2"
        />

        {/* Prominent peak markers */}
        {peaks.map((pk) => {
          const px = xAt(pk.index);
          const py = yCurve(pk.value);
          return (
            <g key={pk.label}>
              <line
                x1={px}
                x2={px}
                y1={pad.top}
                y2={histY + histHeight}
                stroke="#EF4444"
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.55"
              />
              <circle cx={px} cy={py} r="3.5" fill="#DC2626" />
              <text
                x={Math.min(pad.left + plotW - 60, px + 6)}
                y={Math.max(pad.top + 10, py - 6)}
                fontSize="10"
                fill="#18181B"
                className="num"
              >
                {pk.label}: {pk.wavelength} nm
              </text>
            </g>
          );
        })}

        {/* Plot border */}
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={curveHeight}
          fill="none"
          stroke="#E4E4E7"
          strokeWidth="1"
        />

        {/* Observed colour strip */}
        <text
          x={pad.left - 8}
          y={barY + barHeight / 2 + 3}
          textAnchor="end"
          fontSize="9.5"
          fill="#71717A"
        >
          Colour
        </text>
        {points.map((p, i) => (
          <rect
            key={`c-${i}`}
            x={pad.left + i * binW}
            y={barY}
            width={binW + 0.6}
            height={barHeight}
            fill={p.color}
          />
        ))}
        <rect
          x={pad.left}
          y={barY}
          width={plotW}
          height={barHeight}
          fill="none"
          stroke="#E4E4E7"
          strokeWidth="1"
        />

        {/* Intensity bars coloured by observed spectrum */}
        <text
          x={pad.left - 8}
          y={histY + histHeight / 2 + 3}
          textAnchor="end"
          fontSize="9.5"
          fill="#71717A"
        >
          Intensity
        </text>
        {points.map((p, i) => {
          const h = Math.max(1, (p.smoothed / yMax) * histHeight);
          return (
            <rect
              key={`h-${i}`}
              x={pad.left + i * binW}
              y={histY + histHeight - h}
              width={binW + 0.4}
              height={h}
              fill={p.color}
            />
          );
        })}
        <rect
          x={pad.left}
          y={histY}
          width={plotW}
          height={histHeight}
          fill="none"
          stroke="#E4E4E7"
          strokeWidth="1"
        />

        {/* Wavelength axis labels */}
        {wlTicks.map((wl) => {
          const x = pad.left + ((wl - 400) / 300) * plotW;
          return (
            <text
              key={`wl-${wl}`}
              x={x}
              y={histY + histHeight + 16}
              textAnchor="middle"
              fontSize="10"
              fill="#71717A"
              className="num"
            >
              {wl} nm
            </text>
          );
        })}

        {/* Hover crosshair */}
        {hovered && (
          <g>
            <line
              x1={xAt(hoverIdx)}
              x2={xAt(hoverIdx)}
              y1={pad.top}
              y2={histY + histHeight}
              stroke="#111827"
              strokeWidth="1"
              opacity="0.35"
            />
            <circle
              cx={xAt(hoverIdx)}
              cy={yCurve(hovered.smoothed)}
              r="3.5"
              fill="#111827"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
