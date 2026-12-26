import { Router } from 'express';
import { pool } from '../config/db.js';

const router = Router();

const ALLOWED_KEYS = new Set([
  'account_capital',
  'max_stop_pct',
  'max_pivot_ext_pct',
  'max_risk_per_trade_pct',
  'max_portfolio_heat_pct',
  'active_skin',
  'sound_enabled',
  'reduced_motion'
]);

router.get('/', async (_req, res) => {
  const { rows } = await pool.query(`SELECT key, value FROM app_settings`);
  const out = {};
  for (const r of rows) {
    if (ALLOWED_KEYS.has(r.key)) out[r.key] = r.value;
  }
  res.json(out);
});

router.put('/', async (req, res) => {
  const updates = req.body || {};
  for (const [k, v] of Object.entries(updates)) {
    if (!ALLOWED_KEYS.has(k)) continue;
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [k, JSON.stringify(v)]
    );
  }
  const { rows } = await pool.query(`SELECT key, value FROM app_settings`);
  const out = {};
  for (const r of rows) {
    if (ALLOWED_KEYS.has(r.key)) out[r.key] = r.value;
  }
  res.json(out);
});

export default router;
