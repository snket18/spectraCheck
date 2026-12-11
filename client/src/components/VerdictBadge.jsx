import { CheckCircle2, AlertTriangle } from "lucide-react";

function VerdictBadge({ verdict, size = "md" }) {
  if (verdict === "INVALID_IMAGE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-500/15 text-slate-300 border border-slate-600 px-2 py-0.5 text-xs font-semibold">
        <AlertTriangle size={size === "lg" ? 16 : 13} /> INVALID IMAGE
      </span>
    );
  }
  const pure = verdict === "PURE";
  const cls = pure ? "badge-pure" : "badge-adulterated";
  const Icon = pure ? CheckCircle2 : AlertTriangle;
  const pad = size === "lg" ? "px-3 py-1 text-sm" : "";
  return (
    <span className={`${cls} ${pad}`}>
      <Icon size={size === "lg" ? 16 : 13} />
      {pure ? "PURE" : "ADULTERATED"}
    </span>
  );
}

export default VerdictBadge;
