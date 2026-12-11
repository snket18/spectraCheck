// Build + download a CSV of scan records (filtered view).
const HEADERS = [
  "id",
  "sample_label",
  "location_name",
  "latitude",
  "longitude",
  "verdict",
  "water_pct",
  "urea_pct",
  "starch_pct",
  "confidence",
  "created_at",
];

function escapeCsv(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function scansToCsv(scans) {
  const lines = [HEADERS.join(",")];
  for (const scan of scans) {
    lines.push(HEADERS.map((key) => escapeCsv(scan[key])).join(","));
  }
  return lines.join("\r\n");
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
