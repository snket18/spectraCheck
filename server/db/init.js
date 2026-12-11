// ----------------------------------------------------------------------------
// db/init.js — Idempotent schema bootstrap + first-run seeding.
//
// `initDb()`:
//   1. CREATE TABLE IF NOT EXISTS scans (...)
//   2. Non-destructive migrations: ALTER TABLE scans ADD COLUMN IF NOT EXISTS
//      + verdict constraint expansion (existing data untouched).
//   3. If the table is empty, insert 6 realistic Pune sample records.
//
// Runs automatically on server start; can also be run standalone:
//   node db/init.js
// ----------------------------------------------------------------------------

import "dotenv/config";
import { sql } from "./index.js";
import { buildSeedRows } from "./seedData.js";

// Verdicts supported. Original PURE/ADULTERATED kept for back-compat; the four
// specific adulterant verdicts + PURE added per project requirements.
export const VERDICTS = [
  "PURE",
  "ADULTERATED",
  "SYNTHETIC_UREA",
  "WATER_DILUTION",
  "DETERGENT",
  "STARCH",
];

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS scans (
    id            SERIAL PRIMARY KEY,
    sample_label  VARCHAR(100) NOT NULL,
    location_name VARCHAR(150),
    latitude      NUMERIC(9,6),
    longitude     NUMERIC(9,6),
    verdict       VARCHAR(20) NOT NULL CHECK (verdict IN (${VERDICTS.map((v) => `'${v}'`).join(", ")})),
    water_pct     NUMERIC(5,2) DEFAULT 0,
    urea_pct      NUMERIC(5,2) DEFAULT 0,
    starch_pct    NUMERIC(5,2) DEFAULT 0,
    confidence    NUMERIC(5,2) NOT NULL,
    spectral_data JSONB NOT NULL,
    created_at    TIMESTAMP DEFAULT NOW(),
    milk_variety  VARCHAR(20) DEFAULT 'COW',
    fssai_status  VARCHAR(20) DEFAULT 'PASS',
    fat_pct       NUMERIC(4,2) DEFAULT 3.80,
    snf_pct       NUMERIC(4,2) DEFAULT 8.60,
    detergent_pct NUMERIC(5,2) DEFAULT 0
  );
`;

// Non-destructive migrations for existing tables. Never drops data.
const MIGRATIONS_SQL = [
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS milk_variety VARCHAR(20) DEFAULT 'COW';`,
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS fssai_status VARCHAR(20) DEFAULT 'PASS';`,
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS fat_pct NUMERIC(4,2) DEFAULT 3.80;`,
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS snf_pct NUMERIC(4,2) DEFAULT 8.60;`,
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS detergent_pct NUMERIC(5,2) DEFAULT 0;`,
  // Expand verdict CHECK without touching existing rows. Safe if constraint absent.
  `ALTER TABLE scans DROP CONSTRAINT IF EXISTS scans_verdict_check;`,
  `ALTER TABLE scans ADD CONSTRAINT scans_verdict_check CHECK (verdict IN (${VERDICTS.map((v) => `'${v}'`).join(", ")}));`,
];

// Helpful indexes for the filters exposed by the API.
const CREATE_INDEXES_SQL = [
  `CREATE INDEX IF NOT EXISTS idx_scans_created_at ON scans (created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_scans_verdict ON scans (verdict);`,
];

export async function initDb() {
  // 1. Ensure table exists.
  await sql(CREATE_TABLE_SQL);

  // 2. Non-destructive migrations.
  for (const stmt of MIGRATIONS_SQL) {
    await sql(stmt);
  }

  for (const stmt of CREATE_INDEXES_SQL) {
    await sql(stmt);
  }

  // 3. Seed on first run if empty.
  const countRows = await sql`SELECT COUNT(*)::int AS count FROM scans;`;
  const count = countRows?.[0]?.count ?? 0;

  if (count === 0) {
    const seeds = buildSeedRows();

    for (const s of seeds) {
      await sql`
        INSERT INTO scans (
          sample_label, location_name, latitude, longitude, verdict,
          water_pct, urea_pct, starch_pct, confidence, spectral_data, created_at
        ) VALUES (
          ${s.sample_label}, ${s.location_name}, ${s.latitude}, ${s.longitude}, ${s.verdict},
          ${s.water_pct}, ${s.urea_pct}, ${s.starch_pct}, ${s.confidence},
          ${JSON.stringify(s.spectral_data)}::jsonb,
          NOW() - (${s.created_at_offset_hours} * INTERVAL '1 hour')
        );
      `;
    }

    console.log(`[db] Seeded ${seeds.length} sample scan records.`);
    return { created: true, seeded: seeds.length };
  }

  console.log(`[db] scans table ready (${count} existing rows).`);
  return { created: true, seeded: 0 };
}

// Allow `node db/init.js` as a one-off setup command.
const isMain = process.argv[1] && process.argv[1].endsWith("init.js");
if (isMain) {
  initDb()
    .then(() => {
      console.log("[db] Initialization complete.");
      process.exit(0);
    })
    .catch((error) => {
      console.error("[db] Initialization failed:", error);
      process.exit(1);
    });
}

export default initDb;
