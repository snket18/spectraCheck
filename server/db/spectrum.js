// ----------------------------------------------------------------------------
// db/spectrum.js — Synthetic spectral model used to seed realistic records.
//
// Produces spectra in the exact JSONB shape persisted in `spectral_data`:
// an array of { wavelength, intensity, r, g, b } points across 400nm–700nm.
// Mirrors the client model in client/src/utils/spectrumAnalyzer.js.
// ----------------------------------------------------------------------------

export const WAVELENGTH_MIN = 400;
export const WAVELENGTH_MAX = 700;
export const SAMPLE_COUNT = 300;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const clamp255 = (x) => Math.max(0, Math.min(255, Math.round(x)));

const FLOOR = 0.65;
const SCATTER_AMP = 0.18;
const HUMP_CENTER = 540;
const HUMP_WIDTH = 160;
const BLUE_TILT = 0.15;

export const WATER_AMP_K = 0.6;
export const WATER_FLOOR_K = 0.1;
export const STARCH_AMP_K = 0.45;
export const STARCH_FLOOR_K = 0.06;
export const UREA_NOTCH_K = 0.9;
export const UREA_AMP_K = 0.0;
export const UREA_NOTCH_CENTER = 430;
export const UREA_NOTCH_WIDTH = 25;

/** Convert a wavelength (nm) to an approximate sRGB colour (0..255). */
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
  return {
    r: r > 0 ? clamp255(255 * Math.pow(r * factor, gamma)) : 0,
    g: g > 0 ? clamp255(255 * Math.pow(g * factor, gamma)) : 0,
    b: b > 0 ? clamp255(255 * Math.pow(b * factor, gamma)) : 0,
  };
}

/** Normalised scattering shape S(λ): 0 at edges, ~1 at peak; slight blue tilt. */
export function scatterShape(w) {
  const bell = Math.max(0, 1 - Math.abs(w - HUMP_CENTER) / HUMP_WIDTH);
  const blueTilt =
    BLUE_TILT * (1 - (w - WAVELENGTH_MIN) / (WAVELENGTH_MAX - WAVELENGTH_MIN));
  return bell + blueTilt;
}

/** Intensity model for a sample with given adulterant percentages. */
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

/** Generate a full spectrum array of { wavelength, intensity, r, g, b }. */
export function generateSpectrum(adulterants = {}, count = SAMPLE_COUNT) {
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const wavelength =
      WAVELENGTH_MIN + ((WAVELENGTH_MAX - WAVELENGTH_MIN) * i) / (count - 1);
    const intensity = intensityAt(wavelength, adulterants);
    const { r, g, b } = wavelengthToRGB(wavelength);
    points.push({
      wavelength: Math.round(wavelength * 100) / 100,
      intensity: Math.round(intensity * 1e4) / 1e4,
      r: Math.round((r / 255) * intensity * 1e4) / 1e4,
      g: Math.round((g / 255) * intensity * 1e4) / 1e4,
      b: Math.round((b / 255) * intensity * 1e4) / 1e4,
    });
  }
  return points;
}
