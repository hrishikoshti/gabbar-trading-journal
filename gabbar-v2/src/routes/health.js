import { Router } from 'express';
import { pool } from '../config/db.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const start = Date.now();
    const { rows } = await pool.query(`
      SELECT
        current_user AS db_user,
        current_database() AS db_name,
        (SELECT COUNT(*)::int FROM schema_migrations) AS migrations_applied
    `);
    res.json({
      status: 'ok',
      db: 'connected',
      latency_ms: Date.now() - start,
      ...rows[0]
    });
  } catch (err) {
    res.status(503).json({ status: 'degraded', db: 'unreachable', error: err.message });
  }
});

export default router;
