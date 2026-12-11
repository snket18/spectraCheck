import { useEffect, useRef, useState } from "react";
import {
  Upload,
  Camera,
  X,
  RotateCcw,
  Printer,
  Download,
  History,
  ArrowLeft,
  ArrowRight,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Layers,
} from "lucide-react";
import SpectrumPlot from "./components/SpectrumPlot";
import Logo from "./components/Logo";
import HeroSpectrumCard from "./components/HeroSpectrumCard";
import { TRANSLATIONS } from "./i18n";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5001";

const MILK_VARIETIES = {
  cow: { id: "cow", fatMin: 3.2, snfMin: 8.3 },
  buffalo: { id: "buffalo", fatMin: 6.0, snfMin: 9.0 },
  goat: { id: "goat", fatMin: 3.0, snfMin: 8.0 },
  toned: { id: "toned", fatMin: 3.0, snfMin: 8.5 },
};

const SEVERITY_STYLE = {
  safe: {
    pill: "bg-emerald-50/80 text-emerald-900 border-emerald-200/80",
    accent: "bg-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    pill: "bg-amber-50/80 text-amber-900 border-amber-200/80",
    accent: "bg-amber-600",
    Icon: AlertTriangle,
  },
  danger: {
    pill: "bg-red-50/80 text-red-900 border-red-200/80",
    accent: "bg-red-600",
    Icon: AlertOctagon,
  },
};

export default function App() {
  const [lang, setLang] = useState("en");
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [milkType, setMilkType] = useState("cow");
  const activeMilk = MILK_VARIETIES[milkType] || MILK_VARIETIES.cow;
  const [phoneProfile, setPhoneProfile] = useState("auto");
  const [pureRef, setPureRef] = useState(() => {
    try {
      const saved = localStorage.getItem("spectracheck_pure_ref");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [calibrating, setCalibrating] = useState(false);

  const handleSetPureRef = (file) => {
    if (!file) return;
    setError("");
    setCalibrating(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/extract`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: reader.result }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.detail || json.error || "Could not calibrate.");
        setPureRef(json);
        localStorage.setItem("spectracheck_pure_ref", JSON.stringify(json));
      } catch (err) {
        setError(err.message);
      } finally {
        setCalibrating(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const clearPureRef = () => {
    setPureRef(null);
    localStorage.removeItem("spectracheck_pure_ref");
  };

  const [view, setView] = useState("home"); // 'home' | 'scan' | 'result' | 'history'
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [showRgb, setShowRgb] = useState(true);
  const [showBaseline, setShowBaseline] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  const exportCsv = () => {
    if (!result?.points?.length) return;
    const header = "wavelength_nm,r,g,b,intensity_rgb,smoothed";
    const rows = result.points.map(
      (p) => `${p.wavelength},${p.r},${p.g},${p.b},${p.intensity},${p.smoothed}`,
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spectracheck_${result.classId || "scan"}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // History state
  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/history`);
      if (res.ok) {
        const data = await res.json();
        setHistoryItems(data.items || []);
      }
    } catch {
      // ignore
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistory = () => {
    stopCamera();
    setView("history");
    loadHistory();
  };

  const deleteHistoryItem = async (id) => {
    setHistoryItems((prev) => prev.filter((item) => item.id !== id));
    try {
      await fetch(`${API_BASE}/api/history/${id}`, { method: "DELETE" });
    } catch {
      // ignore
    }
  };

  const openHistoryResult = (item) => {
    setResult(item);
    setPreviewUrl(null);
    setView("result");
  };

  // Camera state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCameraInputRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const openCamera = async () => {
    setCameraError("");
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      nativeCameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      // Fallback to native phone camera input (works even over local HTTP Wi-Fi)
      nativeCameraInputRef.current?.click();
    }
  };

  const analyzeDataUrl = async (dataUrl, filename) => {
    setError("");
    setAnalyzing(true);
    setPreviewUrl(dataUrl);
    try {
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: dataUrl,
          filename,
          phone: phoneProfile,
          pureReference: pureRef,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || "Analysis failed.");
      setResult(json);
      setView("result");
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileUpload = (file) => {
    if (!file) return;
    stopCamera();
    const reader = new FileReader();
    reader.onload = () => analyzeDataUrl(reader.result, file.name);
    reader.onerror = () => setError("Failed to read the selected image.");
    reader.readAsDataURL(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith("image/")) {
      handleFileUpload(file);
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopCamera();
    analyzeDataUrl(dataUrl, `capture_${Date.now()}.jpg`);
  };

  const reset = () => {
    stopCamera();
    setResult(null);
    setPreviewUrl(null);
    setError("");
    setCameraError("");
    setView("home");
  };

  const openScan = () => {
    stopCamera();
    setResult(null);
    setPreviewUrl(null);
    setError("");
    setCameraError("");
    setView("scan");
  };

  const sev = result
    ? SEVERITY_STYLE[result.classMeta?.severity] || SEVERITY_STYLE.safe
    : null;

  return (
    <div className="min-h-screen bg-[#F4F0E8] text-[#152421] flex flex-col overflow-x-hidden">
      {/* Hidden native camera input fallback for mobile browsers */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileUpload(e.target.files?.[0])}
      />

      {/* 3px Visible Spectrum Hairline */}
      <div className="spectrum-rule !h-[3px] no-print" />

      {/* Deep Forest Masthead — clean & overlap-free on 360px mobile */}
      <header className="bg-[#16302B] text-[#F4F0E8] border-b border-[#0F231F] sticky top-0 z-10 no-print">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={reset}
            className="text-sm font-semibold tracking-tight text-[#F4F0E8] hover:opacity-85 transition-opacity flex items-center gap-2.5 shrink-0"
          >
            <Logo className="w-6 h-6" />
            <span>SpectraCheck</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Language Switcher */}
            <div className="inline-flex rounded border border-white/15 bg-white/5 p-0.5 text-[11px]">
              {[
                { id: "en", label: "EN" },
                { id: "mr", label: "मराठी" },
                { id: "hi", label: "हिंदी" },
              ].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLang(l.id)}
                  className={`px-1.5 sm:px-2 py-1 rounded-sm transition-colors ${
                    lang === l.id
                      ? "bg-[#E8C08B] text-[#16302B] font-medium"
                      : "text-[#E6E0D4] hover:text-white"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openHistory}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 sm:px-3 py-1.5 rounded border transition-colors ${
                view === "history"
                  ? "bg-white/15 text-white border-white/30"
                  : "text-[#E6E0D4] hover:text-white border-white/15 hover:border-white/30 bg-white/5"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{t.history}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-12 space-y-6">
        {/* Main Landing Page (Editorial 2-Column Hero) */}
        {view === "home" && (
          <div className="space-y-10">
            {/* 2-Column Hero */}
            <section className="hero-grid rounded-lg border border-[#E2DACB] bg-[#F7F3EB]/70 p-6 sm:p-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-6 space-y-5">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#E5EDE7] border border-[#C9DBD0] text-[11px] font-medium text-[#16302B]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                    Smartphone Optical Spectrometry
                  </div>

                  <h1 className="font-editorial text-4xl sm:text-5xl tracking-tight text-[#16302B] leading-[1.06]">
                    {t.heroStart}{" "}
                    <span className="italic text-[#B45B35]">{t.heroAccent}</span>
                  </h1>

                  <p className="text-sm text-[#4A5B56] leading-relaxed">
                    {t.heroSub}
                  </p>

                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={openScan}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#F4F0E8] bg-[#16302B] hover:bg-[#1F423B] rounded-md shadow-sm transition-colors"
                    >
                      {t.checkPurityCta}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={openHistory}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#16302B] bg-[#FFFDF9] border border-[#DFD8CA] hover:border-[#16302B] rounded-md transition-colors"
                    >
                      <History className="w-4 h-4" />
                      {t.history}
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <HeroSpectrumCard />
                </div>
              </div>
            </section>

            {/* Optical Specs Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Spectral Band", value: "400–700 nm" },
                { label: "Screened States", value: "Pure · Water · Starch" },
                { label: "Statutory Norms", value: "FSSAI Fat & SNF" },
                { label: "Screening Time", value: "< 2 Seconds" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md px-4 py-3"
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#7A7467]">
                    {stat.label}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-[#16302B] num mt-1">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* 3-Card Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md p-5 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-[#B45B35] font-semibold num">
                  01
                </div>
                <h2 className="text-sm font-semibold text-[#16302B]">
                  {t.whatWeScreenTitle}
                </h2>
                <p className="text-xs text-[#55635E] leading-relaxed">
                  {t.whatWeScreenBody}
                </p>
              </div>

              <div className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md p-5 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-[#B45B35] font-semibold num">
                  02
                </div>
                <h2 className="text-sm font-semibold text-[#16302B]">
                  {t.howItWorksTitle}
                </h2>
                <p className="text-xs text-[#55635E] leading-relaxed">
                  {t.howItWorksBody}
                </p>
              </div>

              <div className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md p-5 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-[#B45B35] font-semibold num">
                  03
                </div>
                <h2 className="text-sm font-semibold text-[#16302B]">
                  {t.everydayTitle}
                </h2>
                <p className="text-xs text-[#55635E] leading-relaxed">
                  {t.everydayBody}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Upload / Capture Page */}
        {view === "scan" && (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] hover:text-[#B45B35] py-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.backHome}
              </button>
              <span className="font-editorial text-xl text-[#16302B]">
                {t.scanPageTitle}
              </span>
            </div>

            <section className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md p-6 sm:p-7 shadow-[0_2px_10px_rgba(22,48,43,0.05)] space-y-5">
              {/* Milk Variety Selector (FSSAI Norms) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B675E] mr-1">
                    {t.milkVariety}
                  </span>
                  {Object.values(MILK_VARIETIES).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMilkType(m.id)}
                      className={`px-3 py-1 text-xs rounded border transition-colors ${
                        milkType === m.id
                          ? "bg-[#16302B] text-[#F4F0E8] border-[#16302B] font-medium"
                          : "bg-white text-[#4A5B56] border-[#DFD8CA] hover:border-[#16302B]"
                      }`}
                    >
                      {t[m.id]}
                    </button>
                  ))}
                </div>
                <div className="text-xs text-[#6B675E] num">
                  {t.fssaiNorm}: Fat ≥ {activeMilk.fatMin.toFixed(1)}% · SNF ≥{" "}
                  {activeMilk.snfMin.toFixed(1)}%
                </div>
              </div>

              {/* Camera Profile & Session Pure Reference Calibration */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B675E] mr-1">
                    Camera
                  </span>
                  {[
                    { id: "auto", label: "Auto" },
                    { id: "motorola", label: "Motorola" },
                    { id: "vivo", label: "Vivo" },
                  ].map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => setPhoneProfile(ph.id)}
                      className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                        phoneProfile === ph.id
                          ? "bg-[#16302B] text-[#F4F0E8] border-[#16302B] font-medium"
                          : "bg-white text-[#4A5B56] border-[#DFD8CA] hover:border-[#16302B]"
                      }`}
                    >
                      {ph.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {pureRef ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded">
                        <CheckCircle2 className="w-3 h-3" />
                        Pure Ref Active
                      </span>
                      <button
                        type="button"
                        onClick={clearPureRef}
                        className="text-[11px] text-[#6B675E] hover:text-red-700 underline"
                      >
                        Clear
                      </button>
                    </>
                  ) : (
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] bg-[#F4F0E8] hover:bg-[#EAE3D5] border border-[#DFD8CA] px-3 py-1 rounded cursor-pointer transition-colors">
                      {calibrating ? "Calibrating…" : "Set Pure Reference"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={calibrating}
                        onChange={(e) => handleSetPureRef(e.target.files?.[0])}
                      />
                    </label>
                  )}
                </div>
              </div>

              {cameraOpen ? (
                <div className="space-y-4">
                  <div className="relative rounded overflow-hidden bg-black border border-[#E6E4DF] aspect-video">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-3/4 h-12 border border-white/65 rounded-sm" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-600 border border-[#E6E4DF] rounded hover:bg-stone-50 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={captureFromCamera}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#141413] hover:bg-stone-800 rounded transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture & Analyze
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Upload / Drag-and-Drop */}
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`flex flex-col items-center justify-center border border-dashed rounded-md p-8 text-center cursor-pointer transition-all ${
                      dragActive
                        ? "border-[#16302B] bg-[#E9EFEA]"
                        : "border-[#C9C1B2] bg-[#FAF7F0] hover:border-[#16302B] hover:bg-[#EFF3EE]"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-[#E5EDE7] text-[#16302B] flex items-center justify-center mb-3">
                      <Upload className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium text-[#16302B]">
                      {analyzing ? t.extracting : t.uploadTitle}
                    </span>
                    <span className="text-xs text-[#6B675E] mt-1">
                      {t.uploadSub}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={analyzing}
                      onChange={(e) => handleFileUpload(e.target.files?.[0])}
                    />
                  </label>

                  {/* Camera Capture */}
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={openCamera}
                    className="flex flex-col items-center justify-center border border-[#DFD8CA] bg-[#FAF7F0] rounded-md p-8 text-center hover:border-[#B45B35] hover:bg-[#F9EFE8] transition-all disabled:opacity-50"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#F5E3D7] text-[#B45B35] flex items-center justify-center mb-3">
                      <Camera className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium text-[#16302B]">
                      {t.cameraTitle}
                    </span>
                    <span className="text-xs text-[#6B675E] mt-1">
                      {t.cameraSub}
                    </span>
                  </button>
                </div>
              )}

              {cameraError && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded p-3">
                  {cameraError}
                </p>
              )}

              {error && (
                <div className="flex items-start gap-3 bg-[#FEF6F5] border border-[#F2C9C4] rounded-md p-4">
                  <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[#7F1D1D]">
                      Invalid Spectrum Image
                    </div>
                    <p className="text-xs text-[#991B1B] leading-relaxed">
                      {error.includes("ValueError:")
                        ? error.split("ValueError:").pop().trim()
                        : error}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* History View */}
        {view === "history" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] hover:text-[#B45B35] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Home
              </button>
              <span className="text-xs text-[#6B675E] num">
                {historyItems.length} saved {historyItems.length === 1 ? "scan" : "scans"}
              </span>
            </div>

            <section className="bg-[#FFFDF9] border border-[#DFD8CA] rounded-md overflow-hidden shadow-[0_2px_10px_rgba(22,48,43,0.04)]">
              <div className="px-6 py-4 border-b border-[#EFECE6] flex items-center justify-between">
                <h1 className="font-editorial text-2xl text-[#16302B]">Scan History</h1>
              </div>

              {historyLoading ? (
                <div className="p-10 text-center text-xs text-[#6B675E]">
                  Loading scan history…
                </div>
              ) : historyItems.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm text-[#4A5B56]">No scans recorded yet.</p>
                  <button
                    type="button"
                    onClick={openScan}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#16302B] hover:bg-[#1E4039] px-4 py-2 rounded transition-colors"
                  >
                    {t.analyzeSample}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6]">
                  {historyItems.map((item) => {
                    const st =
                      SEVERITY_STYLE[item.classMeta?.severity] || SEVERITY_STYLE.safe;
                    return (
                      <div
                        key={item.id}
                        className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF7F0] transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border ${st.pill}`}
                            >
                              {item.classMeta?.verdict || "SCANNED"}
                            </span>
                            <span className="text-sm font-medium text-[#16302B] truncate">
                              {item.classMeta?.label || item.classId}
                            </span>
                          </div>
                          <div className="text-xs text-[#6B675E] num flex items-center gap-2 flex-wrap">
                            <span>{item.filename}</span>
                            <span>·</span>
                            <span>Confidence {item.confidence}%</span>
                            {item.createdAt && (
                              <>
                                <span>·</span>
                                <span>{new Date(item.createdAt).toLocaleString()}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openHistoryResult(item)}
                            className="text-xs font-medium text-[#16302B] border border-[#DFD8CA] bg-white hover:border-[#16302B] px-3 py-1.5 rounded transition-colors"
                          >
                            View Report
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteHistoryItem(item.id)}
                            aria-label="Delete scan"
                            className="p-1.5 text-[#7A7467] hover:text-red-700 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Results Flow (shown only after uploading or capturing) */}
        {view === "result" && result && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 no-print">
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] hover:text-[#B45B35] py-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.backHome}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] border border-[#DFD8CA] bg-white hover:border-[#16302B] px-3 py-1.5 rounded transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.downloadCsv}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16302B] border border-[#DFD8CA] bg-white hover:border-[#16302B] px-3 py-1.5 rounded transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t.printPdf}
                </button>
                <button
                  type="button"
                  onClick={openScan}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F0E8] bg-[#16302B] hover:bg-[#1E4039] px-3 py-1.5 rounded transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t.newSample}
                </button>
              </div>
            </div>
            {/* 1. Classification Verdict */}
            <section className="bg-white border border-[#E6E4DF] rounded-md overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className={`h-1 w-full ${sev.accent}`} />
              <div className="p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded border ${sev.pill}`}
                      >
                        <sev.Icon className="w-3.5 h-3.5" />
                        {result.classMeta.verdict}
                      </span>
                      <span className="text-xs text-stone-500 num">
                        {t.confidence} {result.confidence}%
                      </span>
                      <span className="text-xs text-[#16302B] bg-[#E5EDE7] px-2 py-0.5 rounded font-medium">
                        {t[milkType]} · FSSAI Fat ≥ {activeMilk.fatMin.toFixed(1)}% / SNF ≥{" "}
                        {activeMilk.snfMin.toFixed(1)}%
                      </span>
                    </div>
                    <h1 className="font-editorial text-3xl sm:text-4xl text-[#141413] tracking-tight leading-tight">
                      {result.classMeta.label}
                    </h1>
                    <p className="text-sm text-stone-600 leading-relaxed max-w-2xl">
                      {result.classMeta.summary}
                    </p>
                  </div>

                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Analyzed diffraction sample"
                      className="w-28 h-28 object-cover rounded border border-[#E6E4DF] bg-stone-950 shrink-0"
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-[#EFECE6]">
                  <div>
                    <div className="text-[11px] text-stone-400 uppercase tracking-wider">
                      Peak Response
                    </div>
                    <div className="text-sm font-medium text-[#141413] num mt-1">
                      {result.features.maxIntensity.toFixed(2)} a.u.
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-400 uppercase tracking-wider">
                      Prominent Peaks
                    </div>
                    <div className="text-sm font-medium text-[#141413] num mt-1">
                      {result.peaks.map((p) => `${p.wavelength} nm`).join(" · ") || "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-400 uppercase tracking-wider">
                      Blue / Green
                    </div>
                    <div className="text-sm font-medium text-[#141413] num mt-1">
                      {result.features.blueToGreen.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-400 uppercase tracking-wider">
                      Red / Blue
                    </div>
                    <div className="text-sm font-medium text-[#141413] num mt-1">
                      {result.features.redToBlue.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Possible Health Effects & Causes */}
            <section className="bg-white border border-[#E6E4DF] rounded-md p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-4">
                {result.classMeta.verdict === "PURE"
                  ? "Safety & Nutritional Assessment"
                  : "Possible Health Effects & Causes of Adulteration"}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {result.classMeta.healthEffects.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded bg-[#FAF9F7] border border-[#EFECE6]"
                  >
                    <div className="text-sm font-medium text-[#141413]">
                      {item.title}
                    </div>
                    <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-5 pt-4 border-t border-[#EFECE6] text-xs text-stone-500 leading-relaxed">
                <strong className="text-stone-700 font-medium">Scope note:</strong>{" "}
                {result.classMeta.screeningNote}
              </p>
            </section>

            {/* 3. Measured Spectrum & Observed Colour */}
            <section className="bg-white border border-[#E6E4DF] rounded-md p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-stone-400" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    {t.measuredSpectrum}
                  </h2>
                </div>
                <div className="flex items-center gap-4 no-print">
                  <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showBaseline}
                      onChange={(e) => setShowBaseline(e.target.checked)}
                      className="rounded border-stone-300 text-[#16302B] focus:ring-[#16302B]"
                    />
                    {t.showBaseline}
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showRgb}
                      onChange={(e) => setShowRgb(e.target.checked)}
                      className="rounded border-stone-300 text-[#16302B] focus:ring-[#16302B]"
                    />
                    {t.showRgb}
                  </label>
                </div>
              </div>

              <SpectrumPlot
                points={result.points}
                peaks={result.peaks}
                showRgb={showRgb}
                pureBaseline={result.pureBaseline || []}
                showBaseline={showBaseline}
              />
            </section>
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#DFD8CA] bg-[#EDE7DC]/60 py-4 no-print">
        <div className="max-w-4xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#6B675E]">
          <span>{t.footerLeft}</span>
          <span>{t.footerRight}</span>
        </div>
      </footer>
    </div>
  );
}
