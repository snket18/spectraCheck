import { NavLink } from "react-router-dom";
import { ScanLine, LayoutDashboard, Home, Activity } from "lucide-react";

const links = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/scan", label: "Live Scanner", icon: ScanLine },
  { to: "/dashboard", label: "Purity Dashboard", icon: LayoutDashboard },
];

function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950">
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <NavLink
          to="/"
          className="flex items-center gap-2 font-semibold tracking-tight"
          aria-label="SpectraCheck home"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-white">
            <Activity size={16} />
          </span>
          <span className="text-slate-100">SpectraCheck</span>
          <span className="hidden sm:inline text-xs text-slate-500 font-normal">
            Milk Purity
          </span>
        </NavLink>

        <nav className="flex items-center gap-1" aria-label="Primary">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${
                  isActive
                    ? "bg-slate-800 text-emerald-300"
                    : "text-slate-300 hover:text-slate-100 hover:bg-slate-800/60"
                }`
              }
            >
              <Icon size={15} />
              <span className="hidden sm:inline">{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
