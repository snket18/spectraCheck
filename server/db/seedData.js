// ----------------------------------------------------------------------------
// db/seedData.js — Six realistic sample milk test records across Pune
// neighbourhoods, inserted on first run when the `scans` table is empty.
// ----------------------------------------------------------------------------

import { generateSpectrum } from "./spectrum.js";

/**
 * Each seed mirrors a real-world style field test.
 * verdict must be 'PURE' or 'ADULTERATED'; percentages are NUMERIC(5,2).
 */
export const SEED_SCANS = [
  {
    sample_label: "Morning Toned Milk - A",
    location_name: "Bibwewadi, Pune",
    latitude: 18.4733,
    longitude: 73.8614,
    verdict: "PURE",
    water_pct: 0.0,
    urea_pct: 0.0,
    starch_pct: 0.0,
    confidence: 96.4,
    spectrum: {},
    created_at_offset_hours: 5,
  },
  {
    sample_label: "Kirana Shop Milk Packet",
    location_name: "Katraj, Pune",
    latitude: 18.4528,
    longitude: 73.8614,
    verdict: "ADULTERATED",
    water_pct: 22.0,
    urea_pct: 0.0,
    starch_pct: 0.0,
    confidence: 88.7,
    spectrum: { water: 22 },
    created_at_offset_hours: 4,
  },
  {
    sample_label: "Dairy Farm Fresh Milk",
    location_name: "Kondhwa, Pune",
    latitude: 18.4655,
    longitude: 73.8878,
    verdict: "PURE",
    water_pct: 0.0,
    urea_pct: 0.0,
    starch_pct: 0.0,
    confidence: 95.1,
    spectrum: {},
    created_at_offset_hours: 3,
  },
  {
    sample_label: "Street Vendor Milk",
    location_name: "Swargate, Pune",
    latitude: 18.5018,
    longitude: 73.8636,
    verdict: "ADULTERATED",
    water_pct: 0.0,
    urea_pct: 14.0,
    starch_pct: 0.0,
    confidence: 84.3,
    spectrum: { urea: 14 },
    created_at_offset_hours: 2,
  },
  {
    sample_label: "Cooperative Society Milk",
    location_name: "Kothrud, Pune",
    latitude: 18.5074,
    longitude: 73.8077,
    verdict: "PURE",
    water_pct: 0.0,
    urea_pct: 0.0,
    starch_pct: 0.0,
    confidence: 97.2,
    spectrum: {},
    created_at_offset_hours: 1,
  },
  {
    sample_label: "Bulk Milk Supplier Batch",
    location_name: "Hadapsar, Pune",
    latitude: 18.5089,
    longitude: 73.926,
    verdict: "ADULTERATED",
    water_pct: 0.0,
    urea_pct: 0.0,
    starch_pct: 18.0,
    confidence: 86.9,
    spectrum: { starch: 18 },
    created_at_offset_hours: 0,
  },
];

/** Materialise seed rows with generated JSONB spectral_data. */
export function buildSeedRows() {
  return SEED_SCANS.map((s) => ({
    sample_label: s.sample_label,
    location_name: s.location_name,
    latitude: s.latitude,
    longitude: s.longitude,
    verdict: s.verdict,
    water_pct: s.water_pct,
    urea_pct: s.urea_pct,
    starch_pct: s.starch_pct,
    confidence: s.confidence,
    spectral_data: generateSpectrum(s.spectrum),
    created_at_offset_hours: s.created_at_offset_hours,
  }));
}
