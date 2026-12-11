# SpectraCheck

AI-powered smartphone spectrometry platform that screens milk for adulteration
(**Water**, **Urea**, **Starch**) in under 10 seconds using a low-cost (<₹500)
3D-printed clip-on spectrometer with a recycled **CD diffraction grating
(~500 lines/mm)** and a **white LED** light source. Under ₹5/test, reagent-free.

- Frontend: **React (JavaScript, not TypeScript) + Vite + Tailwind CSS + React Router + Lucide React + Recharts**
- Backend: **Node.js + Express.js (ES Modules, JavaScript)**
- Database: **Neon Tech serverless PostgreSQL** via **`@neondatabase/serverless`** (`DATABASE_URL`)

---

## Project structure

```
edi-spectraCheck/
├── client/                     # React + Vite + Tailwind frontend
│   ├── index.html
│   ├── vite.config.js
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── .env.example            # VITE_API_URL=http://localhost:5000
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── index.css
│       ├── components/         # Navbar, Footer, SpectralChart, VerdictBadge, AdulterantBars, KpiCard
│       ├── pages/              # Home (/), Scan (/scan), Dashboard (/dashboard)
│       ├── api/                # api.js (REST client)
│       ├── lib/                # csv.js
│       └── utils/
│           └── spectrumAnalyzer.js   # canvas spectral extractor + deterministic classifier
└── server/                     # Express + Neon backend (ES Modules)
    ├── index.js                # app bootstrap (cors, dotenv, express.json, routes)
    ├── .env.example            # DATABASE_URL, PORT=5000
    ├── db/
    │   ├── index.js            # neon() client
    │   ├── init.js             # CREATE TABLE IF NOT EXISTS + first-run seed
    │   ├── seedData.js         # 6 Pune sample records
    │   └── spectrum.js         # synthetic spectral model for seeding
    └── routes/
        └── scans.js            # /api/health, /api/scans, /api/stats
```

---

## Database schema

```sql
CREATE TABLE IF NOT EXISTS scans (
  id            SERIAL PRIMARY KEY,
  sample_label  VARCHAR(100) NOT NULL,
  location_name VARCHAR(150),
  latitude      NUMERIC(9,6),
  longitude     NUMERIC(9,6),
  verdict       VARCHAR(20) NOT NULL CHECK (verdict IN ('PURE', 'ADULTERATED')),
  water_pct     NUMERIC(5,2) DEFAULT 0,
  urea_pct      NUMERIC(5,2) DEFAULT 0,
  starch_pct    NUMERIC(5,2) DEFAULT 0,
  confidence    NUMERIC(5,2) NOT NULL,
  spectral_data JSONB NOT NULL,   -- [{ wavelength, intensity, r, g, b }, ...]
  created_at    TIMESTAMP DEFAULT NOW()
);
```

On first run `db/init.js` creates the table (if missing) and, **if empty**, seeds six
realistic milk records across Pune neighbourhoods: **Bibwewadi, Katraj, Kondhwa,
Swargate, Kothrud, Hadapsar**.

## REST API (`/server/routes/scans.js`, mounted at `/api`)

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Express + Neon DB liveness (`SELECT 1`) |
| GET | `/api/scans` | all scans `ORDER BY created_at DESC`; optional `?verdict=PURE|ADULTERATED` |
| POST | `/api/scans` | validate + insert; returns saved row |
| DELETE | `/api/scans/:id` | delete by id |
| GET | `/api/stats` | `total_scans`, `pure_count`, `adulterated_count`, `average_confidence`, `most_common_adulterant`, … |

POST body: `sample_label`, `location_name?`, `latitude?`, `longitude?`, `verdict`
(`PURE`|`ADULTERATED`), `water_pct?`, `urea_pct?`, `starch_pct?`, `confidence`,
`spectral_data` (non-empty `[{wavelength,intensity,r,g,b}]`).

---

## Scanner (`client/src/utils/spectrumAnalyzer.js`)

Pure-JS, no DOM at import time. Steps:

1. **Render / capture** — live camera (`getUserMedia`, rear camera preferred,
   horizontal alignment guide), uploaded image, or 4 one-click synthetic
   diffraction strips (`Pure Milk`, `Water Adulterated (22%)`, `Urea Adulterated
   (14%)`, `Starch Adulterated (18%)`) drawn as realistic RGB gradients on canvas.
2. **`analyzePixels`** samples pixel rows across the chosen spectrum region on an
   HTML5 `<canvas>`, maps pixel X → wavelength **400nm–700nm**, recovers
   normalized intensity (0..1) and RGB channel curves → `[{wavelength,intensity,r,g,b}]`.
3. **`classifySpectrum`** — deterministic feature classifier (peak shifts,
   blue-to-red ratio, scattering amplitude, localized ~430nm urea notch, baseline
   deviation vs reference) → `{ verdict, water_pct, urea_pct, starch_pct,
   confidence }`. Structured so a **TensorFlow.js / TFLite** model can replace it.
4. **Baseline calibration** — "Set pure baseline" stores a pure reference in
   `localStorage` (`spectracheck.pureBaseline.v1`) to normalize lighting.

> Every result shows confidence and is **screening, not laboratory certification.**

---

## Setup & run

### Prerequisites
- Node.js **18+** (tested on 20)
- A **Neon** PostgreSQL database (free at https://neon.tech) — copy its connection string

### 1. Clone & enter
```bash
cd edi-spectraCheck
```

### 2. Backend (`/server`)
```bash
cd server
npm install

# create your env file (never commit real secrets)
cp .env.example .env
#   edit .env:
#     DATABASE_URL=postgresql://<user>:<password>@<endpoint>.neon.tech/<db>?sslmode=require
#     PORT=5000

npm start            # production  (node index.js)
# or: npm run dev    # watch mode  (node --watch index.js)
# one-off schema + seed without starting server:
#   npm run init-db
```
Server listens on `http://localhost:5000`. Verify:
```bash
curl http://localhost:5000/api/health
curl http://localhost:5000/api/stats
curl "http://localhost:5000/api/scans?verdict=ADULTERATED"
```

### 3. Frontend (`/client`) — in a second terminal
```bash
cd client
npm install

cp .env.example .env
#   edit .env:
#     VITE_API_URL=http://localhost:5000

npm run dev          # http://localhost:5173
# production build:
#   npm run build && npm run preview
```

### 4. Connect Neon DB
1. Create a project at https://neon.tech.
2. Copy **Connection string** (`postgresql://…neon.tech/…?sslmode=require`).
3. Put it in `server/.env` as `DATABASE_URL`.
4. Restart `npm start`. The `scans` table is created and seeded automatically.
   Inspect with `psql "$DATABASE_URL" -c 'SELECT * FROM scans;'` or Neon's SQL editor.

### Run both servers together
```bash
# terminal 1
cd server && npm start
# terminal 2
cd client && npm run dev
```
Open http://localhost:5173 → **Live Scanner** (`/scan`); try **Demo Presets**
(no camera needed); **Purity Dashboard** (`/dashboard`).

---

## Notes

- On macOS, port 5000 may be occupied by the system ControlCenter; set `PORT` in
  `server/.env` to a free port (e.g. `5001`) and match `VITE_API_URL`.
- Camera access requires a secure context (`localhost` or HTTPS).
- No reagents; spectral data is processed on-device. Saving a scan sends only the
  extracted `spectral_data` + metadata to your own API/DB.
