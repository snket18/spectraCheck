import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(__dirname, "../data/dataset_manifest.json");

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set in server/.env");
  }

  const sql = neon(databaseUrl);

  // 1. Users table (ready for upcoming login/auth)
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      name          VARCHAR(120) NOT NULL,
      email         VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at    TIMESTAMP DEFAULT NOW()
    )
  `;

  // 2. Reference dataset samples table (25 real OpenCV-extracted samples)
  await sql`
    CREATE TABLE IF NOT EXISTS dataset_samples (
      id            VARCHAR(64) PRIMARY KEY,
      class_id      VARCHAR(32) NOT NULL,
      phone         VARCHAR(32) NOT NULL,
      phone_label   VARCHAR(64) NOT NULL,
      filename      VARCHAR(255) NOT NULL,
      image_url     TEXT NOT NULL,
      verdict       VARCHAR(32) NOT NULL,
      confidence    NUMERIC(5,2) NOT NULL,
      peaks         JSONB NOT NULL,
      features      JSONB NOT NULL,
      points        JSONB NOT NULL,
      created_at    TIMESTAMP DEFAULT NOW()
    )
  `;

  // 3. Analysis history table (every new uploaded/captured sample)
  await sql`
    CREATE TABLE IF NOT EXISTS analysis_history (
      id                SERIAL PRIMARY KEY,
      user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
      filename          VARCHAR(255) NOT NULL,
      class_id          VARCHAR(32) NOT NULL,
      verdict           VARCHAR(32) NOT NULL,
      confidence        NUMERIC(5,2) NOT NULL,
      nearest_sample_id VARCHAR(64),
      peaks             JSONB NOT NULL,
      features          JSONB NOT NULL,
      points            JSONB NOT NULL,
      created_at        TIMESTAMP DEFAULT NOW()
    )
  `;

  const raw = await fs.readFile(MANIFEST_PATH, "utf-8");
  const manifest = JSON.parse(raw);
  const samples = manifest.samples || [];

  let saved = 0;
  for (const s of samples) {
    const cls = manifest.classes[s.classId];
    const verdict = cls?.verdict || "PURE";
    const confidence = s.prediction?.confidence ?? 95.0;

    await sql`
      INSERT INTO dataset_samples (
        id, class_id, phone, phone_label, filename, image_url,
        verdict, confidence, peaks, features, points
      )
      VALUES (
        ${s.id},
        ${s.classId},
        ${s.phone},
        ${s.phoneLabel},
        ${s.filename},
        ${s.imageUrl},
        ${verdict},
        ${confidence},
        ${JSON.stringify(s.peaks)}::jsonb,
        ${JSON.stringify(s.features)}::jsonb,
        ${JSON.stringify(s.points)}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        class_id    = EXCLUDED.class_id,
        phone       = EXCLUDED.phone,
        phone_label = EXCLUDED.phone_label,
        filename    = EXCLUDED.filename,
        image_url   = EXCLUDED.image_url,
        verdict     = EXCLUDED.verdict,
        confidence  = EXCLUDED.confidence,
        peaks       = EXCLUDED.peaks,
        features    = EXCLUDED.features,
        points      = EXCLUDED.points
    `;
    saved += 1;
  }

  const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM dataset_samples`;
  console.log(
    JSON.stringify({
      status: "ok",
      tablesReady: ["users", "dataset_samples", "analysis_history"],
      upserted: saved,
      totalInDb: count,
    }),
  );
}

main().catch((err) => {
  console.error("[seedDataset] Error:", err?.message || err);
  process.exit(1);
});
