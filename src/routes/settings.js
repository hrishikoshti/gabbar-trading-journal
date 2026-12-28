import { Router } from 'express';
import { pool, withTransaction } from '../config/db.js';

const router = Router();

const ALLOWED_KEYS = new Set([
  'account_capital',
  'max_stop_pct',
  'max_pivot_ext_pct',
  'max_risk_per_trade_pct',
  'max_portfolio_heat_pct',
  'active_skin',
  'sound_enabled',
  'ambience_volume',
  'effects_volume',
  'hover_sounds',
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
  const entries = Object.entries(updates).filter(([k]) => ALLOWED_KEYS.has(k));
  for (const [key, v] of entries) {
    if ((key.endsWith('_volume') && (!Number.isInteger(v) || v < 0 || v > 100)) ||
        (key === 'hover_sounds' && typeof v !== 'boolean'))
      return res.status(400).json({ error: 'Invalid audio setting.' });
  }
  await withTransaction(async client => {
    for (const [k, v] of entries) await client.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [k, JSON.stringify(v)]
    );
  });
  const { rows } = await pool.query(`SELECT key, value FROM app_settings`);
  const out = {};
  for (const r of rows) {
    if (ALLOWED_KEYS.has(r.key)) out[r.key] = r.value;
  }
  res.json(out);
});

export default router;
