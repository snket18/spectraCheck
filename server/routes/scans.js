// ----------------------------------------------------------------------------
// routes/scans.js — REST API for SpectraCheck scan records.
//
// Mounted at /api:
//   GET    /api/health                 -> Express + Neon DB liveness
//   GET    /api/scans[?verdict=...]    -> all scans, created_at DESC
//   POST   /api/scans                  -> validate + insert, returns saved row
//   DELETE /api/scans/:id              -> delete by id
//   GET    /api/stats                  -> aggregate dashboard counts
// ----------------------------------------------------------------------------

import { Router } from "express";
import { sql } from "../db/index.js";
import { VERDICTS } from "../db/init.js";

const router = Router();

const VERDICT_SET = new Set(VERDICTS);
const PURE_VERDICT = "PURE";
const ADULTERANTS = ["Water", "Urea", "Starch", "Detergent"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Postgres NUMERIC arrives as a string; coerce the scan row to JS numbers. */
function toScan(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    sample_label: row.sample_label,
    location_name: row.location_name ?? null,
    latitude: toNumberOrNull(row.latitude),
    longitude: toNumberOrNull(row.longitude),
    verdict: row.verdict,
    water_pct: toNumber(row.water_pct, 0),
    urea_pct: toNumber(row.urea_pct, 0),
    starch_pct: toNumber(row.starch_pct, 0),
    confidence: toNumber(row.confidence, 0),
    spectral_data: Array.isArray(row.spectral_data) ? row.spectral_data : [],
    created_at: row.created_at,
    // --- added milk-quality / screening fields ---
    milk_variety: row.milk_variety ?? "COW",
    fssai_status: row.fssai_status ?? "PASS",
    fat_pct: toNumber(row.fat_pct, 3.8),
    snf_pct: toNumber(row.snf_pct, 8.6),
    detergent_pct: toNumber(row.detergent_pct, 0),
  };
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function validateSpectralData(data) {
  if (!Array.isArray(data) || data.length === 0) {
    return "spectral_data must be a non-empty array of { wavelength, intensity, r, g, b }.";
  }
  for (let i = 0; i < data.length; i += 1) {
    const p = data[i];
    if (!p || typeof p !== "object")
      return `spectral_data[${i}] must be an object.`;
    for (const key of ["wavelength", "intensity", "r", "g", "b"]) {
      if (!isFiniteNumber(p[key])) {
        return `spectral_data[${i}].${key} must be a finite number.`;
      }
    }
  }
  return null;
}

function clampPct(v) {
  const n = toNumber(v, 0);
  return Math.max(0, Math.min(100, n));
}

function clampRange(v, fallback, min, max) {
  const n = toNumber(v, fallback);
  return Math.max(min, Math.min(max, n));
}

function validateCoordinate(value, name, min, max) {
  if (value === undefined || value === null || value === "")
    return { value: null };
  const n = Number(value);
  if (!Number.isFinite(n)) return { error: `${name} must be a number.` };
  if (n < min || n > max)
    return { error: `${name} must be between ${min} and ${max}.` };
  return { value: n };
}

function optionalString(value, name, maxLen) {
  if (value === undefined || value === null || value === "")
    return { value: null };
  if (typeof value !== "string") return { error: `${name} must be a string.` };
  return { value: value.trim().slice(0, maxLen) };
}

// ---------------------------------------------------------------------------
// GET /api/health — verify Express + Neon DB connection.
// ---------------------------------------------------------------------------
router.get("/health", async (request, response) => {
  const startedAt = Date.now();
  try {
    const result = await sql`SELECT 1 AS ok;`;
    const dbConnected =
      Array.isArray(result) && result[0] && Number(result[0].ok) === 1;
    return response.status(200).json({
      status: "ok",
      service: "spectracheck-api",
      express: true,
      database: dbConnected ? "connected" : "unknown",
      db_latency_ms: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return response.status(503).json({
      status: "error",
      service: "spectracheck-api",
      express: true,
      database: "disconnected",
      message: error?.message ?? "Database connection failed.",
      timestamp: new Date().toISOString(),
    });
  }
});

// ---------------------------------------------------------------------------
// GET /api/scans — list scans (newest first), optional ?verdict filter.
// ---------------------------------------------------------------------------
router.get("/scans", async (request, response) => {
  try {
    const { verdict } = request.query;

    if (
      verdict !== undefined &&
      verdict !== "" &&
      !VERDICT_SET.has(String(verdict).toUpperCase())
    ) {
      return response.status(400).json({
        error:
          "Invalid verdict filter. Use one of: " + VERDICTS.join(", ") + ".",
      });
    }

    let rows;
    if (verdict) {
      rows = await sql(
        "SELECT * FROM scans WHERE verdict = $1 ORDER BY created_at DESC;",
        [String(verdict).toUpperCase()],
      );
    } else {
      rows = await sql("SELECT * FROM scans ORDER BY created_at DESC;");
    }

    return response.json(rows.map(toScan));
  } catch (error) {
    return response
      .status(500)
      .json({ error: "Failed to fetch scans.", message: error?.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/scans — validate + insert a new scan record.
// ---------------------------------------------------------------------------
router.post("/scans", async (request, response) => {
  try {
    const body = request.body ?? {};

    // --- sample_label ---
    const sampleLabel =
      typeof body.sample_label === "string" ? body.sample_label.trim() : "";
    if (!sampleLabel)
      return response.status(400).json({ error: "sample_label is required." });
    if (sampleLabel.length > 100) {
      return response
        .status(400)
        .json({ error: "sample_label must be at most 100 characters." });
    }

    // --- location_name ---
    const location = optionalString(body.location_name, "location_name", 150);
    if (location.error)
      return response.status(400).json({ error: location.error });

    // --- latitude / longitude ---
    const lat = validateCoordinate(body.latitude, "latitude", -90, 90);
    if (lat.error) return response.status(400).json({ error: lat.error });
    const lon = validateCoordinate(body.longitude, "longitude", -180, 180);
    if (lon.error) return response.status(400).json({ error: lon.error });

    // --- verdict ---
    const verdict =
      typeof body.verdict === "string" ? body.verdict.toUpperCase() : "";
    if (!VERDICT_SET.has(verdict)) {
      return response
        .status(400)
        .json({
          error: "verdict must be one of: " + VERDICTS.join(", ") + ".",
        });
    }

    // --- percentages ---
    for (const key of [
      "water_pct",
      "urea_pct",
      "starch_pct",
      "detergent_pct",
    ]) {
      if (
        body[key] !== undefined &&
        body[key] !== null &&
        !isFiniteNumber(Number(body[key]))
      ) {
        return response.status(400).json({ error: `${key} must be a number.` });
      }
    }
    const waterPct = clampPct(body.water_pct ?? 0);
    const ureaPct = clampPct(body.urea_pct ?? 0);
    const starchPct = clampPct(body.starch_pct ?? 0);
    const detergentPct = clampPct(body.detergent_pct ?? 0);

    // --- fat / snf ---
    if (
      body.fat_pct !== undefined &&
      body.fat_pct !== null &&
      !isFiniteNumber(Number(body.fat_pct))
    ) {
      return response.status(400).json({ error: "fat_pct must be a number." });
    }
    if (
      body.snf_pct !== undefined &&
      body.snf_pct !== null &&
      !isFiniteNumber(Number(body.snf_pct))
    ) {
      return response.status(400).json({ error: "snf_pct must be a number." });
    }
    const fatPct = clampRange(body.fat_pct, 3.8, 0, 99.99);
    const snfPct = clampRange(body.snf_pct, 8.6, 0, 99.99);

    // --- milk_variety / fssai_status ---
    const milkVariety = optionalString(body.milk_variety, "milk_variety", 20);
    if (milkVariety.error)
      return response.status(400).json({ error: milkVariety.error });
    const fssaiStatus = optionalString(body.fssai_status, "fssai_status", 20);
    if (fssaiStatus.error)
      return response.status(400).json({ error: fssaiStatus.error });

    // --- confidence ---
    if (
      body.confidence === undefined ||
      body.confidence === null ||
      !isFiniteNumber(Number(body.confidence))
    ) {
      return response
        .status(400)
        .json({
          error: "confidence is required and must be a number (0-100).",
        });
    }
    const confidence = Math.max(0, Math.min(100, Number(body.confidence)));

    // --- spectral_data ---
    const spectralError = validateSpectralData(body.spectral_data);
    if (spectralError)
      return response.status(400).json({ error: spectralError });

    const inserted = await sql`
      INSERT INTO scans (
        sample_label, location_name, latitude, longitude, verdict,
        water_pct, urea_pct, starch_pct, confidence, spectral_data,
        milk_variety, fssai_status, fat_pct, snf_pct, detergent_pct
      ) VALUES (
        ${sampleLabel}, ${location.value}, ${lat.value}, ${lon.value}, ${verdict},
        ${waterPct}, ${ureaPct}, ${starchPct}, ${confidence},
        ${JSON.stringify(body.spectral_data)}::jsonb,
        ${milkVariety.value ?? "COW"}, ${fssaiStatus.value ?? "PASS"},
        ${fatPct}, ${snfPct}, ${detergentPct}
      )
      RETURNING *;
    `;

    return response.status(201).json(toScan(inserted[0]));
  } catch (error) {
    return response
      .status(500)
      .json({ error: "Failed to save scan.", message: error?.message });
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/scans/:id — remove a scan by id.
// ---------------------------------------------------------------------------
router.delete("/scans/:id", async (request, response) => {
  try {
    const id = Number(request.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return response.status(400).json({ error: "Invalid scan id." });
    }

    const deleted = await sql`DELETE FROM scans WHERE id = ${id} RETURNING *;`;
    if (deleted.length === 0) {
      return response
        .status(404)
        .json({ error: `No scan found with id ${id}.` });
    }

    return response.json({ success: true, deleted: toScan(deleted[0]) });
  } catch (error) {
    return response
      .status(500)
      .json({ error: "Failed to delete scan.", message: error?.message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/stats — aggregate counts for the dashboard.
// ---------------------------------------------------------------------------
router.get("/stats", async (request, response) => {
  try {
    const totals = await sql`
      SELECT
        COUNT(*)::int AS total_scans,
        COUNT(*) FILTER (WHERE verdict = ${PURE_VERDICT})::int AS pure_count,
        COUNT(*) FILTER (WHERE verdict <> ${PURE_VERDICT})::int AS adulterated_count,
        COALESCE(AVG(confidence), 0)::float8 AS average_confidence,
        COALESCE(AVG(fat_pct), 0)::float8 AS average_fat_pct,
        COALESCE(AVG(snf_pct), 0)::float8 AS average_snf_pct,
        COALESCE(AVG(detergent_pct), 0)::float8 AS average_detergent_pct,
        COUNT(*) FILTER (WHERE fssai_status = 'PASS')::int AS fssai_pass_count,
        COUNT(*) FILTER (WHERE fssai_status = 'FAIL')::int AS fssai_fail_count
      FROM scans;
    `;

    const varietyRows = await sql`
      SELECT COALESCE(milk_variety, 'COW') AS milk_variety, COUNT(*)::int AS count
      FROM scans GROUP BY COALESCE(milk_variety, 'COW');
    `;

    const adulteratedRows = await sql`
      SELECT water_pct::float8 AS water_pct,
             urea_pct::float8 AS urea_pct,
             starch_pct::float8 AS starch_pct,
             detergent_pct::float8 AS detergent_pct,
             verdict
      FROM scans
      WHERE verdict <> ${PURE_VERDICT};
    `;

    const t = totals[0] ?? {
      total_scans: 0,
      pure_count: 0,
      adulterated_count: 0,
      average_confidence: 0,
      average_fat_pct: 0,
      average_snf_pct: 0,
      average_detergent_pct: 0,
      fssai_pass_count: 0,
      fssai_fail_count: 0,
    };

    // Most common adulterant: rank by number of scans where it is present (>0),
    // then by cumulative percentage as a tiebreaker. Verdict also counts.
    const tally = {
      Water: { occurrences: 0, total_pct: 0 },
      Urea: { occurrences: 0, total_pct: 0 },
      Starch: { occurrences: 0, total_pct: 0 },
      Detergent: { occurrences: 0, total_pct: 0 },
    };

    for (const row of adulteratedRows) {
      const w = Number(row.water_pct) || 0;
      const u = Number(row.urea_pct) || 0;
      const s = Number(row.starch_pct) || 0;
      const d = Number(row.detergent_pct) || 0;
      if (w > 0 || row.verdict === "WATER_DILUTION") {
        tally.Water.occurrences += 1;
        tally.Water.total_pct += w;
      }
      if (u > 0 || row.verdict === "SYNTHETIC_UREA") {
        tally.Urea.occurrences += 1;
        tally.Urea.total_pct += u;
      }
      if (s > 0 || row.verdict === "STARCH") {
        tally.Starch.occurrences += 1;
        tally.Starch.total_pct += s;
      }
      if (d > 0 || row.verdict === "DETERGENT") {
        tally.Detergent.occurrences += 1;
        tally.Detergent.total_pct += d;
      }
    }

    let mostCommon = null;
    let best = -1;
    for (const [name, v] of Object.entries(tally)) {
      const score = v.occurrences * 1000 + v.total_pct;
      if (v.occurrences > 0 && score > best) {
        best = score;
        mostCommon = name;
      }
    }

    const totalScans = Number(t.total_scans) || 0;
    const pureCount = Number(t.pure_count) || 0;
    const adulteratedCount = Number(t.adulterated_count) || 0;

    return response.json({
      total_scans: totalScans,
      pure_count: pureCount,
      adulterated_count: adulteratedCount,
      pure_pct:
        totalScans > 0 ? Math.round((pureCount / totalScans) * 1000) / 10 : 0,
      adulterated_pct:
        totalScans > 0
          ? Math.round((adulteratedCount / totalScans) * 1000) / 10
          : 0,
      average_confidence:
        Math.round((Number(t.average_confidence) || 0) * 100) / 100,
      most_common_adulterant: mostCommon ?? "None",
      adulterant_breakdown: {
        water_occurrences: tally.Water.occurrences,
        urea_occurrences: tally.Urea.occurrences,
        starch_occurrences: tally.Starch.occurrences,
        detergent_occurrences: tally.Detergent.occurrences,
      },
      average_fat_pct: Math.round((Number(t.average_fat_pct) || 0) * 100) / 100,
      average_snf_pct: Math.round((Number(t.average_snf_pct) || 0) * 100) / 100,
      average_detergent_pct: Math.round((Number(t.average_detergent_pct) || 0) * 100) / 100,
      fssai_pass_count: Number(t.fssai_pass_count) || 0,
      fssai_fail_count: Number(t.fssai_fail_count) || 0,
      milk_variety_breakdown: varietyRows.reduce((acc, row) => {
        acc[row.milk_variety] = Number(row.count) || 0;
        return acc;
      }, {}),
      adulterants: ADULTERANTS,
      verdicts: VERDICTS,
    });
  } catch (error) {
    return response
      .status(500)
      .json({ error: "Failed to compute stats.", message: error?.message });
  }
});

export default router;
