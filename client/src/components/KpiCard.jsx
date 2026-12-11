function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "text-emerald-400",
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">
          {label}
        </span>
        {Icon && <Icon size={16} className={accent} />}
      </div>
      <div className="num text-2xl font-semibold text-slate-100">{value}</div>
      {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}

export default KpiCard;
