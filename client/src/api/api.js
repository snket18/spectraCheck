// ----------------------------------------------------------------------------
// api.js — thin client for the SpectraCheck Express API.
// Base URL from VITE_API_URL (see .env.example), defaults to localhost:5000.
// ----------------------------------------------------------------------------

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });

  let payload = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }

  if (!response.ok) {
    const message =
      payload?.error ||
      payload?.message ||
      `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

/** GET /api/health */
export function checkHealth() {
  return request("/api/health");
}

/** GET /api/stats */
export function getStats() {
  return request("/api/stats");
}

/** GET /api/scans?verdict=PURE|ADULTERATED */
export function listScans(verdict) {
  const query = verdict ? `?verdict=${encodeURIComponent(verdict)}` : "";
  return request(`/api/scans${query}`);
}

/** POST /api/scans */
export function saveScan(scan) {
  return request("/api/scans", { method: "POST", body: JSON.stringify(scan) });
}

/** DELETE /api/scans/:id */
export function deleteScan(id) {
  return request(`/api/scans/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export { API_URL };
