import { Link } from "react-router-dom";
import {
  ScanLine,
  ClipboardCheck,
  Crosshair,
  Droplets,
  Beaker,
  Wheat,
  ShieldCheck,
  Timer,
  IndianRupee,
  Leaf,
} from "lucide-react";

// 3-step visual workflow (required). Distinct numbered cards, not a template grid.
const STEPS = [
  {
    n: "01",
    title: "Clip-on & diffraction grating setup",
    body: "Snap a 3D-printed clip-on over the phone camera. A recycled CD diffraction grating (~500 lines/mm) splits light from a built-in white LED into a horizontal spectrum strip.",
    icon: Crosshair,
  },
  {
    n: "02",
    title: "Smartphone camera spectrum capture",
    body: "Align the rainbow strip in the on-screen rectangular guide. The app samples pixel rows on a canvas and extracts a 400nm–700nm intensity curve. No reagents, no test strips.",
    icon: ScanLine,
  },
  {
    n: "03",
    title: "Spectral curve & adulterant classification",
    body: "A deterministic spectral classifier compares peak shifts, blue-to-red ratio, scattering amplitude, and baseline deviation to flag Pure vs. Adulterated and estimate water, urea, and starch.",
    icon: ClipboardCheck,
  },
];

const ADULTERANTS = [
  {
    title: "Pure milk",
    icon: Leaf,
    accent: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
    signature: "Baseline scattering",
    body: "Stable 400nm–700nm scattering profile with no extra absorption. The curve sits on the calibrated pure-milk baseline; no added adulterant signature.",
  },
  {
    title: "Water dilution",
    icon: Droplets,
    accent: "text-sky-400 border-sky-500/30 bg-sky-500/10",
    signature: "Reduced scattering amplitude",
    body: "Added water lowers refractive-index contrast, flattening and dimming the curve and reducing scattering amplitude while overall shape is preserved.",
  },
  {
    title: "Urea",
    icon: Beaker,
    accent: "text-amber-400 border-amber-500/30 bg-amber-500/10",
    signature: "Localized ~430nm notch",
    body: "Synthetic urea signature adds a narrow absorption notch near 430nm with a slight baseline deviation against the pure reference.",
  },
  {
    title: "Starch",
    icon: Wheat,
    accent: "text-yellow-400 border-yellow-500/30 bg-yellow-500/10",
    signature: "Increased scattering, bluer",
    body: "Starch granules raise overall scattering and intensity, shifting the blue-to-red ratio upward and broadening the scattering hump.",
  },
];

function Home() {
  return (
    <div className="space-y-8 sm:space-y-10">
      {/* ---- Hero ---- */}
      <section className="card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-3">
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2 py-0.5">
            <IndianRupee size={12} /> under ₹500 clip-on spectrometer
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2 py-0.5">
            <ShieldCheck size={12} /> offline AI screening
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 px-2 py-0.5">
            <Timer size={12} /> under 10 seconds
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100 max-w-3xl">
          Screen milk for water, urea, and starch adulteration from a phone.
        </h1>

        <p className="mt-3 text-slate-400 max-w-2xl leading-relaxed">
          SpectraCheck pairs a low-cost 3D-printed clip-on spectrometer
          (recycled CD diffraction grating, ~500 lines/mm, white LED light
          source) with client-side spectral analysis. It extracts a 400nm–700nm
          diffraction spectrum and classifies each sample as Pure or Adulterated
          in under 10 seconds, under ₹5 per test, with no reagents. AI runs
          on-device; no cloud upload is required for the measurement itself.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link to="/scan" className="btn-primary">
            <ScanLine size={16} /> Start live scan
          </Link>
          <Link to="/dashboard" className="btn-secondary">
            View purity dashboard
          </Link>
        </div>

        <p className="screening-note mt-5 max-w-2xl">
          SpectraCheck is a screening tool. Every result shows its confidence
          and is not a laboratory certification.
        </p>
      </section>

      {/* ---- 3-step workflow ---- */}
      <section aria-labelledby="workflow">
        <h2 id="workflow" className="text-lg font-semibold text-slate-100 mb-4">
          How a measurement works
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <article key={step.n} className="card p-5 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <span className="num text-xs text-slate-500">
                    STEP {step.n}
                  </span>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-slate-800 text-emerald-400">
                    <Icon size={16} />
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-100 mb-1.5">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {step.body}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---- Target adulterants ---- */}
      <section aria-labelledby="adulterants">
        <h2
          id="adulterants"
          className="text-lg font-semibold text-slate-100 mb-1"
        >
          Target adulterants
        </h2>
        <p className="text-sm text-slate-400 mb-4 max-w-2xl">
          Each adulterant leaves a distinct optical signature in the 400nm–700nm
          diffraction spectrum. The classifier compares the measured curve
          against a calibrated pure-milk baseline.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {ADULTERANTS.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className={`rounded-md border p-5 ${item.accent}`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Icon size={16} />
                  <h3 className="text-sm font-semibold text-slate-100">
                    {item.title}
                  </h3>
                </div>
                <div className="num text-xs text-slate-300 mb-1.5">
                  signature: {item.signature}
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {item.body}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---- CTA ---- */}
      <section className="card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Test a sample in under 10 seconds
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Use live camera, upload a spectrum image, or try a one-click demo
            preset — no hardware required to evaluate the pipeline.
          </p>
        </div>
        <Link to="/scan" className="btn-primary shrink-0">
          <ScanLine size={16} /> Open live scanner
        </Link>
      </section>
    </div>
  );
}

export default Home;
