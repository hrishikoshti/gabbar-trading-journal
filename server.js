// SEPA Quest — local server
//
// Everything lives on THIS machine:
//   - The frontend (public/index.html) is served as static files.
//   - The journal's data lives in data/journal.db, a single SQLite file.
//   - Chart.js is served from node_modules (installed by `npm install`,
//     never fetched from a CDN at runtime).
//
// There is no cloud account, no external database, and no dependency on
// any one browser. Start this server, open the printed URL, and you're in —
// stop the server and nothing is running or reachable.

import express from "express";
import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "journal.db");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- Database ----------
// One row, one JSON blob. This mirrors exactly the shape the frontend already
// works with (disciplineScore, coinVault, activeTrades, tradeHistory, eventLog),
// so nothing about the app's existing logic had to be rewritten — only WHERE
// the state is stored changed, not its shape.
//
// If you later want proper relational tables (separate `trades`, `exits`,
// `events` tables you can query directly with SQL), that's a natural next
// step — this schema is deliberately simple so today's version ships fast
// and nothing already logged is at risk.
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS kv_store (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const STATE_KEY = "journal_state_v1";

const getStateStmt = db.prepare("SELECT value FROM kv_store WHERE key = ?");
const upsertStateStmt = db.prepare(`
  INSERT INTO kv_store (key, value, updated_at)
  VALUES (@key, @value, datetime('now'))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`);

function readState() {
  const row = getStateStmt.get(STATE_KEY);
  if (!row) return null;
  try {
    return JSON.parse(row.value);
  } catch {
    return null; // corrupted row — treat as empty rather than crash the server
  }
}

function writeState(stateObj) {
  upsertStateStmt.run({ key: STATE_KEY, value: JSON.stringify(stateObj) });
}

// ---------- App ----------
const app = express();
app.use(express.json({ limit: "10mb" }));

// Chart.js, served straight from the npm package — no CDN call at runtime.
app.use(
  "/vendor/chartjs",
  express.static(path.join(__dirname, "node_modules/chart.js/dist"))
);

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/state", (req, res) => {
  const state = readState();
  res.json(state || {});
});

app.put("/api/state", (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "Expected a JSON object body." });
  }
  try {
    writeState(body);
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to write state:", err);
    res.status(500).json({ error: "Failed to write to the database." });
  }
});

app.get ("/health", (req, res) => {
  res.status(200).json({status:"ok"});
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("");
  console.log("  SEPA QUEST — local journal server running");
  console.log("  ----------------------------------------------");
  console.log(`  Open:     http://localhost:${PORT}`);
  console.log(`  Database: ${DB_PATH}`);
  console.log("  Press Ctrl+C to stop.");
  console.log("");
});
