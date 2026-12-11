import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

// Spectrum chart — the hero readout. Thin 1.5px lines, light gridlines, axis
// labels with units (nm, intensity). Dark-theme styling.
function SpectralChart({
  data = [],
  height = 300,
  showChannels = true,
  showLegend = true,
}) {
  const chartData = data.map((point) => ({
    wavelength: Number(point.wavelength),
    intensity: Number(point.intensity),
    r: Number(point.r),
    g: Number(point.g),
    b: Number(point.b),
  }));

  if (!chartData.length) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed border-slate-800 text-sm text-slate-500"
        style={{ height }}
      >
        No spectrum yet
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={chartData}
          margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#1e293b"
            strokeOpacity={0.7}
          />
          <XAxis
            dataKey="wavelength"
            type="number"
            domain={[400, 700]}
            tick={{ fill: "#94a3b8", fontSize: 11 }}
            tickFormatter={(value) => Math.round(value)}
            label={{
              value: "wavelength (nm)",
              position: "insideBottom",
              offset: -4,
              fill: "#64748b",
              fontSize: 11,
            }}
            stroke="#334155"
          />
          <YAxis
            domain={[0, 1]}
            tick={{ fill: "#94a3b8", fontSize: 11 }}
            label={{
              value: "intensity",
              angle: -90,
              position: "insideLeft",
              fill: "#64748b",
              fontSize: 11,
            }}
            stroke="#334155"
            width={48}
          />
          <Tooltip
            contentStyle={{
              background: "#0f172a",
              border: "1px solid #334155",
              borderRadius: 6,
              fontSize: 12,
            }}
            labelStyle={{ color: "#cbd5e1" }}
            labelFormatter={(value) => `${Number(value).toFixed(1)} nm`}
            formatter={(value, name) => [Number(value).toFixed(3), name]}
          />
          {showLegend && (
            <Legend wrapperStyle={{ fontSize: 12, color: "#cbd5e1" }} />
          )}
          <Line
            type="monotone"
            dataKey="intensity"
            name="intensity"
            stroke="#10b981"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          {showChannels && (
            <>
              <Line
                type="monotone"
                dataKey="r"
                name="R"
                stroke="#ef4444"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="g"
                name="G"
                stroke="#22c55e"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="b"
                name="B"
                stroke="#3b82f6"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
            </>
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default SpectralChart;
