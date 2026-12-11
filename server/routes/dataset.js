import express from "express";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { neon } from "@neondatabase/serverless";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(__dirname, "../data/dataset_manifest.json");
const PYTHON_SCRIPT = path.resolve(__dirname, "../python/analyze_spectrum.py");

const router = express.Router();
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const memoryHistory = [];

let cachedManifest = null;

async function loadManifest() {
  if (cachedManifest) return cachedManifest;
  const raw = await fs.readFile(MANIFEST_PATH, "utf-8");
  cachedManifest = JSON.parse(raw);
  return cachedManifest;
}

// GET /api/dataset — returns pre-extracted OpenCV dataset manifest
router.get("/dataset", async (req, res, next) => {
  try {
    const manifest = await loadManifest();
    const { classId, phone } = req.query;
    let samples = manifest.samples;
    if (classId && classId !== "all") {
      samples = samples.filter((s) => s.classId === classId);
    }
    if (phone && phone !== "all") {
      samples = samples.filter((s) => s.phone === phone);
    }
    res.json({
      generatedBy: manifest.generatedBy,
      totalSamples: manifest.totalSamples,
      leaveOneOutAccuracy: manifest.leaveOneOutAccuracy,
      leaveOneOutCorrect: manifest.leaveOneOutCorrect,
      classes: manifest.classes,
      samples,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/extract — extract spectrum for Pure Milk Reference calibration
router.post("/extract", async (req, res) => {
  const { imageBase64 } = req.body || {};
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return res.status(400).json({ error: "Missing imageBase64 in request body." });
  }
  const match = imageBase64.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  const ext = match ? (match[1].toLowerCase() === "png" ? ".png" : ".jpg") : ".jpg";
  const b64Data = match ? match[2] : imageBase64;
  const tmpFile = path.join(
    os.tmpdir(),
    `spectracheck_ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`,
  );
  try {
    await fs.writeFile(tmpFile, Buffer.from(b64Data, "base64"));
    const { stdout } = await execFileAsync(
      "python3",
      [PYTHON_SCRIPT, "--extract-only", tmpFile],
      { timeout: 15000, maxBuffer: 10 * 1024 * 1024 },
    );
    res.json(JSON.parse(stdout));
  } catch (err) {
    const detail = err?.stderr || err?.message || "Reference extraction failed.";
    res.status(422).json({ error: "Reference extraction failed.", detail });
  } finally {
    fs.unlink(tmpFile).catch(() => {});
  }
});

// POST /api/analyze — accepts base64 image, optional phone profile & pureReference
router.post("/analyze", async (req, res, next) => {
  const {
    imageBase64,
    filename = "upload.jpg",
    phone = "auto",
    pureReference = null,
  } = req.body || {};
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return res.status(400).json({ error: "Missing imageBase64 in request body." });
  }

  const match = imageBase64.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  const ext = match ? (match[1].toLowerCase() === "png" ? ".png" : ".jpg") : ".jpg";
  const b64Data = match ? match[2] : imageBase64;

  const tmpFile = path.join(
    os.tmpdir(),
    `spectracheck_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`,
  );
  let tmpRefFile = null;

  try {
    await fs.writeFile(tmpFile, Buffer.from(b64Data, "base64"));
    const pyArgs = [
      PYTHON_SCRIPT,
      "--analyze",
      tmpFile,
      "--manifest",
      MANIFEST_PATH,
      "--phone",
      String(phone || "auto"),
    ];
    if (pureReference && pureReference.points && pureReference.features) {
      tmpRefFile = path.join(
        os.tmpdir(),
        `spectracheck_refjson_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.json`,
      );
      await fs.writeFile(tmpRefFile, JSON.stringify(pureReference), "utf-8");
      pyArgs.push("--ref-json", tmpRefFile);
    }

    const { stdout } = await execFileAsync("python3", pyArgs, {
      timeout: 15000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const result = JSON.parse(stdout);
    let savedId = null;
    const createdAt = new Date().toISOString();
    if (sql) {
      try {
        const rows = await sql`
          INSERT INTO analysis_history (
            filename, class_id, verdict, confidence, nearest_sample_id,
            peaks, features, points
          )
          VALUES (
            ${filename},
            ${result.classId},
            ${result.classMeta?.verdict || "PURE"},
            ${result.confidence},
            ${result.nearestSampleId || null},
            ${JSON.stringify(result.peaks)}::jsonb,
            ${JSON.stringify(result.features)}::jsonb,
            ${JSON.stringify(result.points)}::jsonb
          )
          RETURNING id
        `;
        savedId = rows[0]?.id ?? null;
      } catch (dbErr) {
        console.warn("[db] Could not save analysis_history:", dbErr?.message);
      }
    }
    const entry = {
      id: savedId ?? Date.now(),
      filename,
      createdAt,
      ...result,
    };
    memoryHistory.unshift(entry);
    if (memoryHistory.length > 50) memoryHistory.pop();
    res.json(entry);
  } catch (err) {
    const detail = err?.stderr || err?.message || "Python OpenCV analysis failed.";
    res.status(422).json({ error: "Spectral analysis failed.", detail });
  } finally {
    fs.unlink(tmpFile).catch(() => {});
    if (tmpRefFile) fs.unlink(tmpRefFile).catch(() => {});
  }
});

// GET /api/history — recent analyzed scans from Neon DB (with in-memory fallback)
router.get("/history", async (req, res) => {
  const manifest = await loadManifest().catch(() => null);
  const classes = manifest?.classes || {};

  if (sql) {
    try {
      const rows = await sql`
        SELECT id, filename, class_id, verdict, confidence, nearest_sample_id,
               peaks, features, points, created_at
        FROM analysis_history
        ORDER BY created_at DESC
        LIMIT 50
      `;
      const items = rows.map((r) => ({
        id: r.id,
        filename: r.filename,
        classId: r.class_id,
        classMeta: classes[r.class_id] || null,
        confidence: Number(r.confidence),
        nearestSampleId: r.nearest_sample_id,
        peaks: r.peaks,
        features: r.features,
        points: r.points,
        createdAt: r.created_at,
      }));
      return res.json({ source: "neon", items });
    } catch (dbErr) {
      console.warn("[db] Falling back to in-memory history:", dbErr?.message);
    }
  }

  return res.json({ source: "memory", items: memoryHistory });
});

// DELETE /api/history/:id — delete a history record
router.delete("/history/:id", async (req, res) => {
  const id = Number(req.params.id);
  const idx = memoryHistory.findIndex((item) => Number(item.id) === id);
  if (idx !== -1) memoryHistory.splice(idx, 1);

  if (sql && Number.isFinite(id)) {
    try {
      await sql`DELETE FROM analysis_history WHERE id = ${id}`;
    } catch (dbErr) {
      console.warn("[db] Could not delete history row:", dbErr?.message);
    }
  }
  res.json({ ok: true, id });
});

export default router;
