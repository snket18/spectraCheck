// ----------------------------------------------------------------------------
// index.js — SpectraCheck Express API entry point (ES Modules).
//
//   - cors
//   - dotenv
//   - express.json()
//   - Neon PostgreSQL bootstrap (create table + first-run seed)
//   - REST routes mounted at /api
// ----------------------------------------------------------------------------

import "dotenv/config";
import express from "express";
import cors from "cors";
import { initDb } from "./db/init.js";
import scansRouter from "./routes/scans.js";
import datasetRouter from "./routes/dataset.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// --- CORS -------------------------------------------------------------------
const corsOrigin = process.env.CORS_ORIGIN?.trim();
app.use(
  cors({
    origin: corsOrigin
      ? corsOrigin
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
      : true,
    credentials: true,
  }),
);

// --- Body parsing -----------------------------------------------------------
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true }));

// --- Root -------------------------------------------------------------------
app.get("/", (request, response) => {
  response.json({
    name: "SpectraCheck API",
    description:
      "AI-powered smartphone spectrometry milk adulteration detection.",
    docs: {
      health: "GET /api/health",
      scans: "GET /api/scans?verdict=PURE|ADULTERATED",
      createScan: "POST /api/scans",
      deleteScan: "DELETE /api/scans/:id",
      stats: "GET /api/stats",
    },
  });
});

// --- API routes -------------------------------------------------------------
app.use("/api", datasetRouter);
app.use("/api", scansRouter);

// --- 404 --------------------------------------------------------------------
app.use((request, response) => {
  response.status(404).json({
    error: `Route not found: ${request.method} ${request.originalUrl}`,
  });
});

// --- Error handler ----------------------------------------------------------
app.use((error, request, response, next) => {
  console.error("[error]", error);
  if (response.headersSent) return next(error);
  return response
    .status(500)
    .json({ error: "Internal server error.", message: error?.message });
});

// --- Bootstrap DB, then listen ----------------------------------------------
async function start() {
  try {
    await initDb();
  } catch (error) {
    // Keep the server up so /api/health can report the DB problem clearly.
    console.error(
      "[db] Failed to initialize database:",
      error?.message ?? error,
    );
  }

  app.listen(PORT, () => {
    console.log(
      `[server] SpectraCheck API listening on http://localhost:${PORT}`,
    );
    console.log(`[server] Health check: http://localhost:${PORT}/api/health`);
  });
}

start();
