// ----------------------------------------------------------------------------
// spectrumAnalyzer.js — Client-side canvas spectral extractor + classifier.
//
// Pipeline (all pure JS, no DOM at import time):
//   1. `renderSyntheticStrip` / `renderSyntheticBuffer` draw realistic RGB
//      diffraction gradients (rainbow + intensity envelope) for demo presets.
//   2. `analyzePixels` samples pixel rows across a chosen spectrum region on
//      an HTML5 <canvas>, maps pixel X -> wavelength (400nm..700nm), recovers
//      normalized intensity (0..1, sensor-luminance / spectral-colour baseline)
//      and records RGB channel curves. Output points: { wavelength, intensity,
//      r, g, b }.
//   3. `classifySpectrum` runs a DETERMINISTIC spectral feature classifier:
//      peak shifts, blue-to-red ratio, scattering amplitude, a localized urea
//      notch, and baseline deviation vs. a reference (pure baseline stored in
//      localStorage, or the built-in pure-milk reference). Output:
//      { verdict, water_pct, urea_pct, starch_pct, confidence, features }.
//
// Structure is intentionally clean so a TensorFlow.js / TFLite web model can
// replace `classifySpectrum` later without touching extraction.
// ----------------------------------------------------------------------------

export const WAVELENGTH_MIN = 400;
export const WAVELENGTH_MAX = 700;
export const SAMPLE_COUNT = 300;
export const BASELINE_STORAGE_KEY = "spectracheck.pureBaseline.v1";

// ---- Synthetic milk spectral model constants -------------------------------
const FLOOR = 0.65;
const SCATTER_AMP = 0.18;
const HUMP_CENTER = 540;
const HUMP_WIDTH = 160;
const BLUE_TILT = 0.15;

const WATER_AMP_K = 0.6; // water reduces scattering amplitude
const WATER_FLOOR_K = 0.1; // water slightly reduces overall floor
const STARCH_AMP_K = 0.45; // starch increases scattering amplitude
const STARCH_FLOOR_K = 0.06; // starch slightly raises floor (whiter)
const UREA_NOTCH_K = 0.9; // urea -> localized absorption notch depth
const UREA_AMP_K = 0.0; // urea does not change scattering amplitude
const UREA_NOTCH_CENTER = 430; // nm
const UREA_NOTCH_WIDTH = 25; // nm

// Classifier tuning.
const PURE_THRESHOLD = 0.05; // adulteration score below this -> PURE
const PCT_EPSILON = 1.5; // estimated % below this -> treat as 0
const WATER_PCT_K = 0.8; // calibrated: measured amp drop -> water %
const STARCH_PCT_K = 0.34; // calibrated: measured amp rise -> starch %
const UREA_PCT_K = 0.48; // calibrated: measured notch depth -> urea %

// ---- small numeric helpers -------------------------------------------------
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x) => clamp(x, 0, 1);
const round2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function average(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i];
  return sum / values.length;
}

function smooth(values, radius = 2) {
  const out = new Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    let sum = 0;
    let count = 0;
    for (
      let j = Math.max(0, i - radius);
      j <= Math.min(values.length - 1, i + radius);
      j += 1
    ) {
      sum += values[j];
      count += 1;
    }
    out[i] = count ? sum / count : values[i];
  }
  return out;
}

function percentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = clamp(
    Math.round((sortedAsc.length - 1) * p),
    0,
    sortedAsc.length - 1,
  );
  return sortedAsc[idx];
}

function wavelengthGrid(count = SAMPLE_COUNT) {
  const grid = new Array(count);
  for (let i = 0; i < count; i += 1) {
    grid[i] =
      WAVELENGTH_MIN + ((WAVELENGTH_MAX - WAVELENGTH_MIN) * i) / (count - 1);
  }
  return grid;
}

function sampleAt(grid, values, wavelength) {
  // nearest-sample lookup on a (monotonic) wavelength grid
  if (!values.length) return 0;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < grid.length; i += 1) {
    const d = Math.abs(grid[i] - wavelength);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return values[best];
}

// ---- wavelength -> RGB -----------------------------------------------------
/** Approximate sRGB colour for a wavelength in nm. Returns 0..255 ints. */
export function wavelengthToRGB(wavelength) {
  const w = wavelength;
  let r = 0;
  let g = 0;
  let b = 0;

  if (w >= 380 && w < 440) {
    r = -(w - 440) / (440 - 380);
    b = 1;
  } else if (w >= 440 && w < 490) {
    g = (w - 440) / (490 - 440);
    b = 1;
  } else if (w >= 490 && w < 510) {
    g = 1;
    b = -(w - 510) / (510 - 490);
  } else if (w >= 510 && w < 580) {
    r = (w - 510) / (580 - 510);
    g = 1;
  } else if (w >= 580 && w < 645) {
    r = 1;
    g = -(w - 645) / (645 - 580);
  } else if (w >= 645 && w <= 780) {
    r = 1;
  }

  let factor;
  if (w < 380) factor = 0;
  else if (w < 420) factor = 0.3 + (0.7 * (w - 380)) / (420 - 380);
  else if (w < 701) factor = 1;
  else if (w < 781) factor = 0.3 + (0.7 * (780 - w)) / (780 - 700);
  else factor = 0;

  const gamma = 0.8;
  const conv = (c) =>
    c > 0 ? Math.round(255 * Math.pow(c * factor, gamma)) : 0;
  return {
    r: clamp(conv(r), 0, 255),
    g: clamp(conv(g), 0, 255),
    b: clamp(conv(b), 0, 255),
  };
}

function luminanceOfColor({ r, g, b }) {
  return clamp01((0.299 * r + 0.587 * g + 0.114 * b) / 255);
}

// ---- synthetic milk intensity model ----------------------------------------
/** Normalised scattering shape S(λ): 0 at edges, ~1 at peak; slight blue tilt. */
export function scatterShape(w) {
  const bell = Math.max(0, 1 - Math.abs(w - HUMP_CENTER) / HUMP_WIDTH);
  const blueTilt =
    BLUE_TILT * (1 - (w - WAVELENGTH_MIN) / (WAVELENGTH_MAX - WAVELENGTH_MIN));
  return bell + blueTilt;
}

/** Intensity (0..1) for a sample carrying given adulterant percentages. */
export function intensityAt(w, { water = 0, urea = 0, starch = 0 } = {}) {
  const waterF = clamp01(water / 100);
  const ureaF = clamp01(urea / 100);
  const starchF = clamp01(starch / 100);

  const amp =
    SCATTER_AMP *
    (1 - waterF * WATER_AMP_K) *
    (1 + starchF * STARCH_AMP_K) *
    (1 - ureaF * UREA_AMP_K);
  const floor =
    FLOOR * (1 - waterF * WATER_FLOOR_K) * (1 + starchF * STARCH_FLOOR_K);

  let intensity = floor + amp * scatterShape(w);

  const notch =
    1 -
    ureaF *
      UREA_NOTCH_K *
      Math.exp(-Math.pow((w - UREA_NOTCH_CENTER) / UREA_NOTCH_WIDTH, 2));
  intensity *= notch;

  return clamp01(intensity);
}

/** Built-in pure-milk reference intensity curve on the 400-700nm grid. */
export function pureReferenceCurve(count = SAMPLE_COUNT) {
  return wavelengthGrid(count).map((w) => intensityAt(w, {}));
}

// ---- synthetic diffraction strip rendering ---------------------------------
export const DEMO_PRESETS = [
  {
    id: "pure",
    label: "Pure Milk",
    adulterants: { water: 0, urea: 0, starch: 0 },
  },
  {
    id: "water",
    label: "Water Adulterated (22%)",
    adulterants: { water: 22, urea: 0, starch: 0 },
  },
  {
    id: "urea",
    label: "Urea Adulterated (14%)",
    adulterants: { water: 0, urea: 14, starch: 0 },
  },
  {
    id: "starch",
    label: "Starch Adulterated (18%)",
    adulterants: { water: 0, urea: 0, starch: 18 },
  },
];

/**
 * Render a realistic RGB diffraction strip into an RGBA buffer.
 * @returns {{ data: Uint8ClampedArray, width: number, height: number }}
 */
export function renderSyntheticBuffer(
  preset,
  { width = 640, height = 140 } = {},
) {
  const adulterants = preset?.adulterants ?? preset ?? {};
  const data = new Uint8ClampedArray(width * height * 4);

  // subtle deterministic noise (no Math.random) for a realistic diffraction strip
  const noise = (x, y) => {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1; // -1..1
  };

  for (let x = 0; x < width; x += 1) {
    const wavelength =
      WAVELENGTH_MIN + ((WAVELENGTH_MAX - WAVELENGTH_MIN) * x) / (width - 1);
    const intensity = intensityAt(wavelength, adulterants);
    const { r, g, b } = wavelengthToRGB(wavelength);

    for (let y = 0; y < height; y += 1) {
      // gentle vertical vignette + faint noise
      const vignette =
        1 - 0.08 * Math.pow(Math.abs(y - height / 2) / (height / 2), 2);
      const jitter = 1 + 0.01 * noise(x, y);
      const scale = clamp01(intensity * vignette * jitter);

      const idx = (y * width + x) * 4;
      data[idx] = clamp(Math.round(r * scale), 0, 255);
      data[idx + 1] = clamp(Math.round(g * scale), 0, 255);
      data[idx + 2] = clamp(Math.round(b * scale), 0, 255);
      data[idx + 3] = 255;
    }
  }

  return { data, width, height };
}

/** Render a synthetic diffraction strip onto a canvas (browser). */
export function renderSyntheticStrip(
  canvas,
  preset,
  { width = 640, height = 140 } = {},
) {
  const buffer = renderSyntheticBuffer(preset, { width, height });
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const imageData = ctx.createImageData(width, height);
  imageData.data.set(buffer.data);
  ctx.putImageData(imageData, 0, 0);
  return buffer;
}

// ---- extraction ------------------------------------------------------------
/**
 * Sample pixel rows across `region` on raw RGBA `image` data and produce a
 * normalized spectrum. `image` = { data, width, height } (canvas ImageData).
 * `region` = { x, y, width, height } in source pixels (defaults to full image).
 */
export function analyzePixels(image, region = null, count = SAMPLE_COUNT) {
  const { data, width, height } = image;
  const reg = region
    ? {
        x: clamp(Math.round(region.x), 0, width - 1),
        y: clamp(Math.round(region.y), 0, height - 1),
        width: clamp(Math.round(region.width), 1, width - Math.round(region.x)),
        height: clamp(
          Math.round(region.height),
          1,
          height - Math.round(region.y),
        ),
      }
    : { x: 0, y: 0, width, height };

  const grid = wavelengthGrid(count);
  const intensityRaw = new Array(count).fill(0);
  const rRaw = new Array(count).fill(0);
  const gRaw = new Array(count).fill(0);
  const bRaw = new Array(count).fill(0);

  // sample inner band to avoid edges of the diffraction strip
  const padY = Math.floor(reg.height * 0.2);
  const rowStart = reg.y + padY;
  const rowEnd = reg.y + reg.height - padY;
  const rows = Math.max(1, rowEnd - rowStart);

  for (let i = 0; i < count; i += 1) {
    const t = count > 1 ? i / (count - 1) : 0;
    const srcCol = clamp(Math.round(reg.x + t * (reg.width - 1)), 0, width - 1);
    const wavelength = grid[i];
    const spectralBase = luminanceOfColor(wavelengthToRGB(wavelength)) || 1e-3;

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let y = rowStart; y < rowEnd; y += 1) {
      const idx = (clamp(y, 0, height - 1) * width + srcCol) * 4;
      sumR += data[idx];
      sumG += data[idx + 1];
      sumB += data[idx + 2];
    }

    const r = clamp01(sumR / rows / 255);
    const g = clamp01(sumG / rows / 255);
    const b = clamp01(sumB / rows / 255);
    const rawLum = clamp01(0.299 * r + 0.587 * g + 0.114 * b);

    // recover scene intensity by removing the spectral-colour baseline
    intensityRaw[i] = clamp01(rawLum / spectralBase);
    rRaw[i] = r;
    gRaw[i] = g;
    bRaw[i] = b;
  }

  const intensity = smooth(intensityRaw, 2);
  const r = smooth(rRaw, 2);
  const g = smooth(gRaw, 2);
  const b = smooth(bRaw, 2);

  return grid.map((wavelength, i) => ({
    wavelength: round2(wavelength),
    intensity: round2(intensity[i]),
    r: round2(r[i]),
    g: round2(g[i]),
    b: round2(b[i]),
  }));
}

/** Convenience: extract + classify directly from a canvas + region. */
export function analyzeCanvas(canvas, region = null, options = {}) {
  const ctx = canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const spectrum = analyzePixels(image, region);
  const classification = classifySpectrum(spectrum, options);
  return { spectrum, classification };
}

// ---- feature extraction ----------------------------------------------------
export function extractFeatures(spectrum, referenceCurve = null) {
  const grid = spectrum.map((p) => p.wavelength);
  const intensity = spectrum.map((p) => p.intensity);
  // input from analyzePixels is already lightly smoothed; reference curves are
  // analytic. We measure features directly on `smoothed` (no double smoothing).
  const smoothed = intensity;
  const sorted = [...smoothed].sort((a, b) => a - b);

  const count = smoothed.length || 1;
  const mean = average(smoothed);

  // scattering amplitude (robust): 95th - 5th percentile
  const p95 = percentile(sorted, 0.95);
  const p05 = percentile(sorted, 0.05);
  const scatterAmp = Math.max(0, p95 - p05);

  // peak wavelength
  let peakIndex = 0;
  for (let i = 1; i < smoothed.length; i += 1) {
    if (smoothed[i] > smoothed[peakIndex]) peakIndex = i;
  }
  const peakWavelength = grid[peakIndex] ?? HUMP_CENTER;

  // blue-to-red ratio
  const blueVals = smoothed.filter((_, i) => grid[i] >= 400 && grid[i] <= 500);
  const redVals = smoothed.filter((_, i) => grid[i] >= 600 && grid[i] <= 700);
  const blue = average(blueVals);
  const red = average(redVals);
  const blueRed = (blue + 1e-3) / (red + 1e-3);

  // localized notch at UREA_NOTCH_CENTER: linear-interp baseline minus actual
  const notchPad = 30;
  const iCenter = sampleAt(grid, smoothed, UREA_NOTCH_CENTER);
  const iLow = sampleAt(grid, smoothed, UREA_NOTCH_CENTER - notchPad);
  const iHigh = sampleAt(grid, smoothed, UREA_NOTCH_CENTER + notchPad);
  const expectedCenter = (iLow + iHigh) / 2;
  const notch430 = Math.max(0, expectedCenter - iCenter);

  // baseline deviation (RMS) vs reference curve resampled to this grid
  let baselineDeviation = 0;
  if (referenceCurve && referenceCurve.length) {
    const refGrid = referenceCurve.map((p) =>
      typeof p === "number" ? null : p.wavelength,
    );
    const refVals = referenceCurve.map((p) =>
      typeof p === "number" ? p : p.intensity,
    );
    let sumSq = 0;
    for (let i = 0; i < smoothed.length; i += 1) {
      let ref;
      if (refGrid[0] == null) {
        // reference passed as plain intensity array on the same grid
        ref =
          refVals[
            clamp(
              Math.round((i / (smoothed.length - 1)) * (refVals.length - 1)),
              0,
              refVals.length - 1,
            )
          ];
      } else {
        ref = sampleAt(refGrid, refVals, grid[i]);
      }
      const d = smoothed[i] - ref;
      sumSq += d * d;
    }
    baselineDeviation = Math.sqrt(sumSq / smoothed.length);
  }

  return {
    mean: round2(mean),
    scatterAmp: round2(scatterAmp),
    peakWavelength: round2(peakWavelength),
    blueRed: round2(blueRed),
    blue: round2(blue),
    red: round2(red),
    notch430: round2(notch430),
    baselineDeviation: round2(baselineDeviation),
    sampleCount: count,
  };
}

// ---- baseline (localStorage) ----------------------------------------------
export function loadBaseline() {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(BASELINE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveBaseline(spectrum) {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(BASELINE_STORAGE_KEY, JSON.stringify(spectrum));
    return true;
  } catch {
    return false;
  }
}

export function clearBaseline() {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(BASELINE_STORAGE_KEY);
  } catch {
    /* no-op */
  }
}


// ---- invalid-image rejection ----------------------------------------------
function std(values) {
  if (!values.length) return 0;
  const m = average(values);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += (values[i] - m) * (values[i] - m);
  return Math.sqrt(sum / values.length);
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na <= 1e-9 || nb <= 1e-9) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export const INVALID_IMAGE = 'INVALID_IMAGE';

/**
 * Validity gate. Returns true ONLY for a genuine horizontal spectral strip
 * (400nm..700nm color dispersion matching the spectral locus). Ordinary
 * photos, blank frames, flat colour, or noise are rejected so the scanner
 * does not force a milk verdict on non-spectrum images.
 */
export function isValidSpectrum(spectrum) {
  if (!Array.isArray(spectrum) || spectrum.length < 8) return false;

  const intensity = spectrum.map((p) => p.intensity);
  const r = spectrum.map((p) => p.r);
  const g = spectrum.map((p) => p.g);
  const b = spectrum.map((p) => p.b);

  if (![...intensity, ...r, ...g, ...b].every((v) => Number.isFinite(v))) return false;

  // intensity sanity: not blank, not fully saturated
  const meanIntensity = average(intensity);
  if (meanIntensity < 0.02 || meanIntensity > 0.985) return false;

  // requires HORIZONTAL spectral colour dispersion in the RAW image
  // (not a flat/uniform frame; unaffected by sensor-luminance recovery)
  const rawColorDispersion = std(r) + std(g) + std(b);
  if (rawColorDispersion < 0.03) return false;

  // spectral-locus match: per-column colour (brightness-normalised) should
  // track the 400..700nm rainbow. Euclidean distance on normalised RGB.
  let distSum = 0;
  let count = 0;
  for (const p of spectrum) {
    const spectral = wavelengthToRGB(p.wavelength);
    const measured = normalizeRGB([p.r, p.g, p.b]);
    const expected = normalizeRGB([spectral.r, spectral.g, spectral.b]);
    if (measured && expected) {
      distSum += Math.hypot(measured[0] - expected[0], measured[1] - expected[1], measured[2] - expected[2]);
      count += 1;
    }
  }
  const avgSpectralDist = count ? distSum / count : 1;

  return avgSpectralDist < 0.45;
}

function normalizeRGB(rgb) {
  const n = Math.hypot(rgb[0], rgb[1], rgb[2]);
  if (n <= 1e-6) return null;
  return [rgb[0] / n, rgb[1] / n, rgb[2] / n];
}

// ---- deterministic classifier ----------------------------------------------
// NOTE: kept pure + side-effect free so a TensorFlow.js / TFLite model can
// later replace this single function while reusing `extractFeatures`.
export function classifySpectrum(spectrum, { baseline = null } = {}) {
  if (!Array.isArray(spectrum) || spectrum.length < 8) {
    return {
      verdict: INVALID_IMAGE,
      invalidImage: true,
      validSpectrum: false,
      water_pct: 0,
      urea_pct: 0,
      starch_pct: 0,
      confidence: 0,
      features: {},
      reason: "Insufficient spectral data.",
    };
  }

  // validity gate: only classify genuine spectral strips; reject other images
  if (!isValidSpectrum(spectrum)) {
    return {
      verdict: INVALID_IMAGE,
      invalidImage: true,
      validSpectrum: false,
      water_pct: 0,
      urea_pct: 0,
      starch_pct: 0,
      confidence: 0,
      features: {},
      reason: "No horizontal spectral color dispersion detected (not a spectrum image).",
    };
  }

  // reference: explicit > stored pure baseline > built-in pure model
  const stored = baseline ?? loadBaseline();
  const referenceCurve =
    stored && stored.length
      ? stored.map((p) => ({
          wavelength: p.wavelength,
          intensity: p.intensity,
        }))
      : pureReferenceCurve().map((intensity, i) => ({
          wavelength:
            WAVELENGTH_MIN +
            ((WAVELENGTH_MAX - WAVELENGTH_MIN) * i) / (SAMPLE_COUNT - 1),
          intensity,
        }));

  const cur = extractFeatures(spectrum, referenceCurve);
  const ref = extractFeatures(
    referenceCurve.map((p) => ({
      wavelength: p.wavelength,
      intensity: p.intensity,
      r: 0,
      g: 0,
      b: 0,
    })),
    referenceCurve,
  );

  const refAmp = ref.scatterAmp > 1e-3 ? ref.scatterAmp : 1e-3;
  const refMean = ref.mean > 1e-3 ? ref.mean : 1e-3;
  const refBlueRed = ref.blueRed > 1e-3 ? ref.blueRed : 1e-3;

  const ampRatio = cur.scatterAmp / refAmp;
  const meanRatio = cur.mean / refMean;
  const blueRedRatio = cur.blueRed / refBlueRed;
  const peakShift = cur.peakWavelength - ref.peakWavelength;
  const notchRel = cur.notch430 - ref.notch430;
  const baselineDeviation = cur.baselineDeviation;

  const pos = (x) => Math.max(0, x);

  // --- scores (0..~1+); higher = stronger evidence of that adulterant ---
  // WATER: reduced scattering + dimmer + flatter; no hue shift, no notch.
  const waterScore =
    pos(1 - ampRatio) * 1.0 +
    pos(1 - meanRatio) * 0.6 -
    pos(notchRel) * 1.5 -
    pos(blueRedRatio - 1) * 1.0;

  // STARCH: increased scattering + brighter + bluer; no notch.
  const starchScore =
    pos(ampRatio - 1) * 1.0 +
    pos(meanRatio - 1) * 0.5 +
    pos(blueRedRatio - 1) * 1.0 -
    pos(notchRel) * 1.5 -
    pos(1 - ampRatio) * 1.0;

  // UREA: localized 430nm notch + slight flatten + baseline deviation.
  const ureaScore =
    pos(notchRel) * 2.0 +
    pos(1 - ampRatio) * 0.2 +
    (peakShift < 0 ? pos(-peakShift) / 60 : 0) * 0.2 -
    pos(ampRatio - 1) * 0.5;

  const scored = [
    { key: "water", label: "Water", score: Math.max(0, waterScore) },
    { key: "starch", label: "Starch", score: Math.max(0, starchScore) },
    { key: "urea", label: "Urea", score: Math.max(0, ureaScore) },
  ].sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];

  // --- percentage estimation (invert the synthetic signature model) ---
  let water_pct = clamp(((1 - ampRatio) / WATER_PCT_K) * 100, 0, 100);
  let starch_pct = clamp(((ampRatio - 1) / STARCH_PCT_K) * 100, 0, 100);
  let urea_pct = clamp((notchRel / UREA_PCT_K) * 100, 0, 100);

  // remove cross-talk: only the dominant adulterant keeps its estimate
  if (top.key === "water") {
    starch_pct = 0;
    urea_pct = 0;
  } else if (top.key === "starch") {
    water_pct = 0;
    urea_pct = 0;
  } else {
    water_pct = 0;
    starch_pct = 0;
  }

  if (water_pct < PCT_EPSILON) water_pct = 0;
  if (starch_pct < PCT_EPSILON) starch_pct = 0;
  if (urea_pct < PCT_EPSILON) urea_pct = 0;

  const estimatedPct =
    top.key === "water"
      ? water_pct
      : top.key === "starch"
        ? starch_pct
        : urea_pct;

  // --- verdict ---
  const adulterated =
    (top.score > PURE_THRESHOLD && estimatedPct >= PCT_EPSILON) ||
    estimatedPct >= PCT_EPSILON * 2;

  if (!adulterated) {
    water_pct = 0;
    urea_pct = 0;
    starch_pct = 0;
  }

  // --- confidence (0..100) ---
  const margin = clamp(top.score - second.score, 0, 1);
  const closeness = clamp(1 - baselineDeviation * 4, 0, 1);
  let confidence;
  if (!adulterated) {
    confidence = clamp(88 + closeness * 10 - top.score * 30, 0, 100);
  } else {
    confidence = clamp(
      70 + top.score * 18 + margin * 12 + closeness * 5,
      0,
      100,
    );
  }

  return {
    verdict: adulterated ? "ADULTERATED" : "PURE",
    water_pct: round2(water_pct),
    urea_pct: round2(urea_pct),
    starch_pct: round2(starch_pct),
    confidence: round2(confidence),
    primary_adulterant: adulterated ? top.label : "None",
    features: {
      ...cur,
      ampRatio: round2(ampRatio),
      meanRatio: round2(meanRatio),
      blueRedRatio: round2(blueRedRatio),
      peakShift: round2(peakShift),
      notchRel: round2(notchRel),
      baselineDeviation: round2(baselineDeviation),
      scores: {
        water: round2(waterScore),
        urea: round2(ureaScore),
        starch: round2(starchScore),
      },
    },
    invalidImage: false,
    validSpectrum: true,
    // Metadata for future ML swap-in.
    model: {
      type: "deterministic-spectral-feature-classifier",
      version: "1.0.0",
    },
  };
}
