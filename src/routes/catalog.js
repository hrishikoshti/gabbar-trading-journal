import { Router } from 'express';
import { pool } from '../config/db.js';

const router = Router();

// Exposes PostgreSQL's self-describing data dictionary (COMMENT ON metadata)
router.get('/', async (_req, res) => {
  const { rows } = await pool.query(`SELECT * FROM v_schema_catalog`);
  const tables = {};
  for (const row of rows) {
    if (!tables[row.table_name]) {
      tables[row.table_name] = {
        description: row.table_description,
        columns: []
      };
    }
    tables[row.table_name].columns.push({
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === 'YES',
      default: row.column_default,
      description: row.column_description
    });
  }
  res.json({ database: 'PostgreSQL 18', tables });
});

export default router;
