// Horizontal percentage bars for water / urea / starch.
const ROWS = [
  { key: "water_pct", label: "Water", color: "#38bdf8" },
  { key: "urea_pct", label: "Urea", color: "#f59e0b" },
  { key: "starch_pct", label: "Starch", color: "#eab308" },
];

function AdulterantBars({ water_pct = 0, urea_pct = 0, starch_pct = 0 }) {
  const values = { water_pct, urea_pct, starch_pct };
  return (
    <div className="space-y-2">
      {ROWS.map((row) => {
        const value = Math.max(0, Math.min(100, Number(values[row.key]) || 0));
        return (
          <div key={row.key}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-400">{row.label}</span>
              <span className="num text-slate-200">{value.toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full rounded-md bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-md transition-all"
                style={{ width: `${value}%`, backgroundColor: row.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default AdulterantBars;
