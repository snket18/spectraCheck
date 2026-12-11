import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  FlaskConical,
  ShieldCheck,
  AlertTriangle,
  Download,
  Search,
  RefreshCw,
  MapPin,
  ChevronDown,
  ChevronUp,
  Trash2,
  X,
  Droplets,
  Beaker,
  Wheat,
  Loader2,
} from "lucide-react";
import { getStats, listScans, deleteScan } from "../api/api.js";
import { scansToCsv, downloadCsv } from "../lib/csv.js";
import KpiCard from "../components/KpiCard.jsx";
import VerdictBadge from "../components/VerdictBadge.jsx";
import FssaiBadge from "../components/FssaiBadge.jsx";
import { fssaiForScan } from "../lib/adulterantInfo.js";
import AdulterantBars from "../components/AdulterantBars.jsx";
import SpectralChart from "../components/SpectralChart.jsx";

const TOP_ADULTERANT_ICON = {
  Water: Droplets,
  Urea: Beaker,
  Starch: Wheat,
  None: FlaskConical,
};

function Dashboard() {
  const [stats, setStats] = useState(null);
  const [scans, setScans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState("ALL"); // ALL | PURE | ADULTERATED
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [drawerScan, setDrawerScan] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsResult, scansResult] = await Promise.all([
        getStats(),
        listScans(),
      ]);
      setStats(statsResult);
      setScans(
        Array.isArray(scansResult) ? scansResult : (scansResult.scans ?? []),
      );
    } catch (err) {
      setError(
        err.message || "Failed to load dashboard data. Is the API running?",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scans.filter((scan) => {
      const verdictOk = filter === "ALL" || scan.verdict === filter;
      if (!verdictOk) return false;
      if (!query) return true;
      return (
        (scan.sample_label || "").toLowerCase().includes(query) ||
        (scan.location_name || "").toLowerCase().includes(query)
      );
    });
  }, [scans, filter, search]);

  const toggleExpand = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = async (scan) => {
    try {
      await deleteScan(scan.id);
      await load();
    } catch (err) {
      setError(err.message || "Failed to delete scan.");
    }
  };

  const handleExport = () => {
    const csv = scansToCsv(filtered);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`spectracheck-scans-${stamp}.csv`, csv);
  };

  const TopAdulterantIcon =
    TOP_ADULTERANT_ICON[stats?.most_common_adulterant] || FlaskConical;

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-100">
            Purity dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Aggregate results across saved screening scans. Data is screening,
            not lab certification.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />{" "}
            Refresh
          </button>
          <button
            className="btn-primary"
            onClick={handleExport}
            disabled={!filtered.length}
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex items-center gap-2">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {/* ---- KPI cards ---- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total tests"
          value={stats?.total_scans ?? 0}
          icon={Activity}
          accent="text-slate-300"
          hint="saved scans"
        />
        <KpiCard
          label="Pure"
          value={stats ? `${stats.pure_pct}%` : "0%"}
          icon={ShieldCheck}
          accent="text-emerald-400"
          hint={`${stats?.pure_count ?? 0} pure scans`}
        />
        <KpiCard
          label="Adulterated alerts"
          value={stats?.adulterated_count ?? 0}
          icon={AlertTriangle}
          accent="text-amber-400"
          hint={stats ? `${stats.adulterated_pct}% of total` : ""}
        />
        <KpiCard
          label="Top adulterant"
          value={stats?.most_common_adulterant ?? "None"}
          icon={TopAdulterantIcon}
          accent="text-yellow-400"
          hint={stats ? `avg confidence ${stats.average_confidence}%` : ""}
        />
      </div>

      {/* ---- filter bar ---- */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap gap-1 rounded-md border border-slate-800 bg-slate-900 p-1"
          role="tablist"
          aria-label="Filter"
        >
          {["ALL", "PURE", "ADULTERATED"].map((value) => (
            <button
              key={value}
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                filter === value
                  ? "bg-slate-800 text-emerald-300"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {value === "ALL"
                ? "All"
                : value === "PURE"
                  ? "Pure"
                  : "Adulterated"}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            size={15}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            className="input pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sample or location"
            aria-label="Search by sample label or location"
          />
        </div>
      </div>

      {/* ---- records ---- */}
      {loading ? (
        <div className="card p-8 flex items-center justify-center text-slate-400 text-sm gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading scans…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">
          No scans match. Save a result from the live scanner.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((scan) => {
            const isOpen = expanded.has(scan.id);
            return (
              <article key={scan.id} className="card">
                <div className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="num text-xs text-slate-500">
                          #{scan.id}
                        </span>
                        <span className="font-medium text-slate-100 truncate">
                          {scan.sample_label}
                        </span>
                        <VerdictBadge verdict={scan.verdict} />
                        <FssaiBadge status={fssaiForScan(scan)} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span className="num">
                          {formatTimestamp(scan.created_at)}
                        </span>
                        {scan.location_name && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} /> {scan.location_name}
                          </span>
                        )}
                        {scan.latitude != null && scan.longitude != null && (
                          <span className="num">
                            {scan.latitude}, {scan.longitude}
                          </span>
                        )}
                        <span className="num">
                          confidence {scan.confidence}%
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        className="btn-secondary"
                        onClick={() => setDrawerScan(scan)}
                      >
                        Inspect curve
                      </button>
                      <button
                        className="btn-ghost"
                        onClick={() => toggleExpand(scan.id)}
                        aria-expanded={isOpen}
                        aria-label={isOpen ? "Collapse" : "Expand"}
                      >
                        {isOpen ? (
                          <ChevronUp size={16} />
                        ) : (
                          <ChevronDown size={16} />
                        )}
                      </button>
                      <button
                        className="btn-ghost text-amber-300 hover:bg-amber-500/10"
                        onClick={() => handleDelete(scan)}
                        aria-label="Delete scan"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 max-w-md">
                    <AdulterantBars
                      water_pct={scan.water_pct}
                      urea_pct={scan.urea_pct}
                      starch_pct={scan.starch_pct}
                    />
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-800 p-4 bg-slate-950/40">
                    <div className="text-xs text-slate-400 mb-2">
                      Saved spectral curve · {scan.spectral_data?.length ?? 0}{" "}
                      points · 400–700 nm
                    </div>
                    <SpectralChart
                      data={scan.spectral_data ?? []}
                      height={220}
                    />
                    <p className="screening-note mt-3">
                      Screening result, not laboratory certification. Water{" "}
                      {scan.water_pct}% · Urea {scan.urea_pct}% · Starch{" "}
                      {scan.starch_pct}% · confidence {scan.confidence}%.
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* ---- curve drawer/modal ---- */}
      {drawerScan && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4"
          onClick={() => setDrawerScan(null)}
        >
          <div
            className="card w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="font-medium text-slate-100">
                  {drawerScan.sample_label}
                </div>
                <div className="text-xs text-slate-400 num">
                  #{drawerScan.id} · {formatTimestamp(drawerScan.created_at)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <VerdictBadge verdict={drawerScan.verdict} />
                <button
                  className="btn-ghost"
                  onClick={() => setDrawerScan(null)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <SpectralChart data={drawerScan.spectral_data ?? []} height={300} />
            <div className="mt-4 max-w-md">
              <AdulterantBars
                water_pct={drawerScan.water_pct}
                urea_pct={drawerScan.urea_pct}
                starch_pct={drawerScan.starch_pct}
              />
            </div>
            <p className="screening-note mt-4">
              Screening result, not laboratory certification. Confidence{" "}
              {drawerScan.confidence}%.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function formatTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

export default Dashboard;
