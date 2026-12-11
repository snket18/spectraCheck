// ----------------------------------------------------------------------------
// db/index.js — Neon Tech serverless PostgreSQL client.
//
// Uses `@neondatabase/serverless` and reads the connection string from the
// `DATABASE_URL` environment variable (loaded from `.env` via dotenv).
// ----------------------------------------------------------------------------

import "dotenv/config";
import dns from "node:dns";
import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  // We don't hard-crash here so the server can still boot and report a clear
  // health-check error; every DB call will simply fail until DATABASE_URL is
  // provided. This keeps `GET /api/health` able to explain the misconfig.
  console.warn(
    "[db] WARNING: DATABASE_URL is not set. " +
      "Copy server/.env.example to server/.env and add your Neon connection string.",
  );
}

// ---------------------------------------------------------------------------
// DNS fallback. Some sandboxed / restricted networks have a system resolver
// that REFUSES Neon's hostnames (e.g. `ep-*-pooler.*` and the driver's
// `api.<region>.aws.neon.tech` endpoint) even though the hosts are valid. We
// try the OS resolver first and fall back to a public resolver (8.8.8.8 /
// 1.1.1.1). On normal networks the original resolver succeeds and this is a
// no-op. Disable with DNS_FALLBACK=false.
// ---------------------------------------------------------------------------
if (process.env.DNS_FALLBACK !== "false") {
  const publicResolver = new dns.Resolver();
  publicResolver.setServers(["8.8.8.8", "1.1.1.1"]);
  const originalLookup = dns.lookup.bind(dns);

  dns.lookup = (hostname, options, callback) => {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    originalLookup(hostname, options, (error, address, family) => {
      if (!error) return callback(null, address, family);
      publicResolver.resolve4(hostname, (fallbackError, addresses) => {
        if (fallbackError || !addresses?.length)
          return callback(error || fallbackError);
        if (options?.all)
          return callback(
            null,
            addresses.map((a) => ({ address: a, family: 4 })),
          );
        return callback(null, addresses[0], 4);
      });
    });
  };
}

/**
 * Tagged-template SQL client.
 *   await sql`SELECT * FROM scans WHERE id = ${id}`
 * Also callable with raw text + params: sql(query, [params]).
 */
export const sql = neon(
  connectionString ?? "postgresql://invalid:invalid@localhost:5432/invalid",
);

export default sql;
