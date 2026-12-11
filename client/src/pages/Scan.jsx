import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Upload,
  Sparkles,
  Crosshair,
  MapPin,
  Save,
  Database,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  LocateFixed,
} from "lucide-react";
import {
  analyzePixels,
  classifySpectrum,
  renderSyntheticStrip,
  DEMO_PRESETS,
  loadBaseline,
  saveBaseline,
  clearBaseline,
  BASELINE_STORAGE_KEY,
} from "../utils/spectrumAnalyzer.js";
import { saveScan } from "../api/api.js";
import SpectralChart from "../components/SpectralChart.jsx";
import VerdictBadge from "../components/VerdictBadge.jsx";
import AdulterantBars from "../components/AdulterantBars.jsx";
import AdulterantInfo from "../components/AdulterantInfo.jsx";
import FssaiBadge from "../components/FssaiBadge.jsx";
import { computeFssaiStatus, infoKeyForAdulterant } from "../lib/adulterantInfo.js";

const MODES = [
  { id: "camera", label: "Live Camera", icon: Camera },
  { id: "upload", label: "Upload Image", icon: Upload },
  { id: "demo", label: "Demo Presets", icon: Sparkles },
];

function Scan() {
  const [mode, setMode] = useState("camera");

  // spectrum + classification
  const [spectrum, setSpectrum] = useState([]);
  const [baseline, setBaseline] = useState(() => loadBaseline());
  const [lastSource, setLastSource] = useState("none");

  // camera
  const videoRef = useRef(null);
  const liveCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const loopRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");

  // canvases
  const previewCanvasRef = useRef(null);
  const fileInputRef = useRef(null);

  // save form
  const [sampleName, setSampleName] = useState("");
  const [locationName, setLocationName] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState(null); // {ok, message}

  const classification = useMemo(
    () => (spectrum.length ? classifySpectrum(spectrum, { baseline }) : null),
    [spectrum, baseline],
  );

  // ---- image -> spectrum ----
  const applyImage = useCallback((imageData, region, sourceLabel) => {
    const extracted = analyzePixels(imageData, region);
    setSpectrum(extracted);
    setLastSource(sourceLabel);
    setSaveState(null);
  }, []);

  // ---- camera ----
  const analyzeCurrentFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = liveCanvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // centered horizontal band where the diffraction strip sits
    const region = {
      x: canvas.width * 0.1,
      y: canvas.height * 0.35,
      width: canvas.width * 0.8,
      height: canvas.height * 0.3,
    };
    applyImage(imageData, region, "Live camera");
  }, [applyImage]);

  const stopCamera = useCallback(() => {
    if (loopRef.current) clearInterval(loopRef.current);
    loopRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API not available in this browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      // live spectral update
      if (loopRef.current) clearInterval(loopRef.current);
      loopRef.current = setInterval(analyzeCurrentFrame, 150);
    } catch (err) {
      setCameraError(err?.message || "Could not access the camera.");
      setCameraActive(false);
    }
  }, [analyzeCurrentFrame]);

  const captureSnapshot = useCallback(() => {
    analyzeCurrentFrame();
    setLastSource("Camera snapshot");
    setSaveState(null);
  }, [analyzeCurrentFrame]);

  useEffect(() => {
    if (mode !== "camera") stopCamera();
  }, [mode, stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // ---- upload ----
  const handleFile = useCallback(
    (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = previewCanvasRef.current;
          const maxW = 960;
          const scale = Math.min(1, maxW / img.width);
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          // diffraction strips are horizontal; sample the central band
          const region = {
            x: 0,
            y: canvas.height * 0.3,
            width: canvas.width,
            height: canvas.height * 0.4,
          };
          applyImage(imageData, region, `Upload: ${file.name}`);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    },
    [applyImage],
  );

  // ---- demo presets ----
  const runDemo = useCallback(
    (preset) => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      renderSyntheticStrip(canvas, preset, { width: 640, height: 140 });
      const ctx = canvas.getContext("2d");
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      applyImage(imageData, null, `Demo: ${preset.label}`);
    },
    [applyImage],
  );

  // ---- baseline calibration ----
  const setPureBaseline = useCallback(() => {
    if (!spectrum.length) return;
    saveBaseline(spectrum);
    setBaseline(spectrum);
    setSaveState({
      ok: true,
      message:
        "Pure baseline stored. Subsequent scans are normalized against it.",
    });
  }, [spectrum]);

  const resetBaseline = useCallback(() => {
    clearBaseline();
    setBaseline(null);
    setSaveState({ ok: true, message: "Baseline cleared." });
  }, []);

  // ---- GPS ----
  const useCurrentGps = useCallback(() => {
    if (!navigator.geolocation) {
      setSaveState({
        ok: false,
        message: "Geolocation is not available in this browser.",
      });
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setGpsLoading(false);
      },
      (err) => {
        setSaveState({ ok: false, message: `GPS error: ${err.message}` });
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, []);

  // ---- save to DB ----
  const handleSave = useCallback(async () => {
    if (!classification || !spectrum.length || classification.invalidImage) {
      setSaveState({ ok: false, message: "Capture a valid spectrum first." });
      return;
    }
    setSaving(true);
    setSaveState(null);
    try {
      const payload = {
        sample_label: (
          sampleName.trim() || `Scan ${new Date().toISOString()}`
        ).slice(0, 100),
        location_name: locationName.trim() || null,
        latitude: latitude === "" ? null : Number(latitude),
        longitude: longitude === "" ? null : Number(longitude),
        verdict: classification.verdict,
        water_pct: classification.water_pct,
        urea_pct: classification.urea_pct,
        starch_pct: classification.starch_pct,
        confidence: classification.confidence,
        fssai_status: computeFssaiStatus(classification),
        spectral_data: spectrum,
      };
      const result = await saveScan(payload);
      setSaveState({
        ok: true,
        message: `Saved scan #${result.id ?? result.scan?.id} to database.`,
      });
    } catch (err) {
      setSaveState({ ok: false, message: err.message || "Failed to save." });
    } finally {
      setSaving(false);
    }
  }, [classification, spectrum, sampleName, locationName, latitude, longitude]);

  const baselineActive = Array.isArray(baseline) && baseline.length > 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-100">
          Live spectrometer scanner
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-2xl">
          Capture a 400nm–700nm diffraction spectrum, inspect the live curve,
          and screen the sample. Results are estimates with a confidence score,
          not laboratory certification.
        </p>
      </header>

      {/* ---- input mode ---- */}
      <div
        className="flex flex-wrap gap-1 rounded-md border border-slate-800 bg-slate-900 p-1"
        role="tablist"
        aria-label="Input mode"
      >
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${
              mode === id
                ? "bg-slate-800 text-emerald-300"
                : "text-slate-400 hover:text-slate-100"
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ---- capture column ---- */}
        <div className="space-y-4">
          {/* LIVE CAMERA */}
          {mode === "camera" && (
            <div className="card p-4 space-y-3">
              <div
                className="relative overflow-hidden rounded-md bg-slate-950 border border-slate-800"
                style={{ aspectRatio: "4 / 3" }}
              >
                <video
                  ref={videoRef}
                  className="absolute inset-0 h-full w-full object-cover"
                  playsInline
                  muted
                  autoPlay
                />
                {/* horizontal rectangular alignment guide */}
                <div className="pointer-events-none absolute inset-x-[8%] top-1/2 -translate-y-1/2 h-[28%] rounded-md border-2 border-emerald-400/80">
                  <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    align diffraction strip here
                  </span>
                </div>
                {!cameraActive && (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                    Camera is off
                  </div>
                )}
              </div>
              <canvas ref={liveCanvasRef} className="hidden" />

              {cameraError && (
                <p className="text-xs text-amber-300 flex items-center gap-1">
                  <AlertTriangle size={13} /> {cameraError}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <button className="btn-primary" onClick={startCamera}>
                    <Camera size={15} /> Start camera
                  </button>
                ) : (
                  <button className="btn-secondary" onClick={stopCamera}>
                    Stop camera
                  </button>
                )}
                <button
                  className="btn-secondary"
                  onClick={captureSnapshot}
                  disabled={!cameraActive}
                >
                  <Crosshair size={15} /> Capture &amp; analyze
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Uses the rear camera when available. Point the clip-on
                spectrometer so the rainbow strip fills the guide.
              </p>
            </div>
          )}

          {/* UPLOAD IMAGE */}
          {mode === "upload" && (
            <div className="card p-4 space-y-3">
              <button
                className="btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} /> Choose spectrum image
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFile}
              />
              <p className="text-[11px] text-slate-500">
                Upload any diffraction-strip image. The central horizontal band
                is sampled. Works offline; nothing is sent until you save.
              </p>
            </div>
          )}

          {/* DEMO PRESETS */}
          {mode === "demo" && (
            <div className="card p-4 space-y-3">
              <p className="text-xs text-slate-400">
                One-click synthetic diffraction strips. Each draws a realistic
                RGB gradient onto a canvas and runs the full extract → classify
                pipeline — no hardware needed.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    className="btn-secondary justify-start"
                    onClick={() => runDemo(preset)}
                  >
                    <Sparkles size={14} /> {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* preview canvas (upload + demo) */}
          <div className={mode === "camera" ? "hidden" : "card p-4"}>
            <div className="text-xs text-slate-400 mb-2">Source preview</div>
            <canvas
              ref={previewCanvasRef}
              className="w-full rounded-md border border-slate-800 bg-slate-950"
            />
          </div>

          {/* baseline calibration */}
          <div className="card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-slate-200">
                Baseline calibration
              </div>
              <span
                className={`text-[11px] ${baselineActive ? "text-emerald-300" : "text-slate-500"}`}
              >
                {baselineActive ? "pure baseline active" : "no baseline"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Capture a known-pure sample, then store its spectrum to normalize
              lighting variations. Saved in your browser (localStorage key{" "}
              <code className="num">{BASELINE_STORAGE_KEY}</code>).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-secondary"
                onClick={setPureBaseline}
                disabled={!spectrum.length}
              >
                <CheckCircle2 size={14} /> Set pure baseline
              </button>
              <button
                className="btn-ghost"
                onClick={resetBaseline}
                disabled={!baselineActive}
              >
                <RotateCcw size={14} /> Clear baseline
              </button>
            </div>
          </div>
        </div>

        {/* ---- spectrum + result column ---- */}
        <div className="space-y-4">
          <div className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-slate-200">
                Spectral curve
              </div>
              <span className="text-[11px] text-slate-500 num">
                {lastSource}
              </span>
            </div>
            <SpectralChart data={spectrum} height={260} />
          </div>

          {/* classification result */}
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-medium text-slate-200">
                Classification
              </div>
              {classification && (
                <div className="flex items-center gap-2">
                  {!classification.invalidImage && (
                    <FssaiBadge status={computeFssaiStatus(classification)} />
                  )}
                  <VerdictBadge verdict={classification.verdict} size="lg" />
                </div>
              )}
            </div>

            {classification ? (
              classification.invalidImage ? (
                <p className="text-sm text-amber-300">
                  {classification.reason ||
                    "Invalid spectrum — no horizontal spectral color dispersion detected."}{" "}
                  Only a genuine 400nm–700nm spectrum is classified; nothing
                  else is detected.
                </p>
              ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Stat
                    label="Confidence"
                    value={`${classification.confidence.toFixed(1)}%`}
                  />
                  <Stat
                    label="Water"
                    value={`${classification.water_pct.toFixed(1)}%`}
                  />
                  <Stat
                    label="Urea"
                    value={`${classification.urea_pct.toFixed(1)}%`}
                  />
                  <Stat
                    label="Starch"
                    value={`${classification.starch_pct.toFixed(1)}%`}
                  />
                </div>

                <AdulterantBars
                  water_pct={classification.water_pct}
                  urea_pct={classification.urea_pct}
                  starch_pct={classification.starch_pct}
                />

                {classification.verdict !== "PURE" && (
                  <AdulterantInfo
                    adulterantKey={infoKeyForAdulterant(classification.primary_adulterant)}
                  />
                )}

                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 num">
                  <span>peak: {classification.features.peakWavelength} nm</span>
                  <span>
                    peak shift: {fmtSigned(classification.features.peakShift)}{" "}
                    nm
                  </span>
                  <span>blue/red: {classification.features.blueRed}</span>
                  <span>scatter amp: {classification.features.scatterAmp}</span>
                  <span>
                    baseline dev: {classification.features.baselineDeviation}
                  </span>
                  <span>primary: {classification.primary_adulterant}</span>
                </div>

                <p className="screening-note">
                  Screening result, not a laboratory certification. Confidence
                  reflects signal separation, not accuracy guarantee. Estimated
                  percentages are relative to a pure-milk reference.
                </p>
              </div>
              )
            ) : (
              <p className="text-sm text-slate-500">
                Capture or select a spectrum to classify.
              </p>
            )}
          </div>

          {/* ---- save to DB ---- */}
          <div className="card p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <Database size={15} className="text-emerald-400" /> Save result to
              database
            </div>

            <div>
              <label className="label" htmlFor="sample-name">
                Sample name
              </label>
              <input
                id="sample-name"
                className="input"
                value={sampleName}
                onChange={(e) => setSampleName(e.target.value)}
                placeholder="e.g. Kothrud morning milk"
                maxLength={100}
              />
            </div>

            <div>
              <label className="label" htmlFor="location">
                Location
              </label>
              <input
                id="location"
                className="input"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="e.g. Kothrud, Pune"
                maxLength={150}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="lat">
                  Latitude
                </label>
                <input
                  id="lat"
                  className="input num"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="18.5074"
                  inputMode="decimal"
                />
              </div>
              <div>
                <label className="label" htmlFor="lon">
                  Longitude
                </label>
                <input
                  id="lon"
                  className="input num"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="73.8077"
                  inputMode="decimal"
                />
              </div>
            </div>

            <button
              className="btn-secondary"
              onClick={useCurrentGps}
              disabled={gpsLoading}
            >
              <LocateFixed size={14} />{" "}
              {gpsLoading ? "Locating…" : "Use current GPS"}
            </button>

            <button
              className="btn-primary w-full"
              onClick={handleSave}
              disabled={saving || !classification || classification.invalidImage}
            >
              <Save size={15} />{" "}
              {saving ? "Saving…" : "Save result to database"}
            </button>

            {saveState && (
              <p
                className={`text-xs flex items-center gap-1 ${saveState.ok ? "text-emerald-300" : "text-amber-300"}`}
              >
                {saveState.ok ? (
                  <CheckCircle2 size={13} />
                ) : (
                  <AlertTriangle size={13} />
                )}{" "}
                {saveState.message}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* synthetic preset note */}
      <p className="text-[11px] text-slate-500 max-w-3xl">
        <MapPin size={11} className="inline mb-0.5" /> No physical hardware?
        Switch to <strong>Demo Presets</strong> to generate synthetic
        diffraction strips and test the entire pipeline. Baseline calibration
        stores data locally; it never leaves your device.
      </p>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-md border border-slate-800 bg-slate-950 px-2 py-1.5">
      <div className="text-[10px] text-slate-500 uppercase tracking-wide">
        {label}
      </div>
      <div className="num text-sm text-slate-100">{value}</div>
    </div>
  );
}

function fmtSigned(n) {
  const v = Number(n) || 0;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
}

export default Scan;
