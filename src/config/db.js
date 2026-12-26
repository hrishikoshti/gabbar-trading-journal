import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool, types } = pg;

// Parse PostgreSQL NUMERIC (OID 1700) and INT8 (OID 20) into JS numbers cleanly
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../db/migrations');

const runtimeConn = process.env.DATABASE_URL;
const adminConn = process.env.DATABASE_ADMIN_URL || runtimeConn;

if (!runtimeConn) {
  throw new Error('DATABASE_URL environment variable is required.');
}

// Runtime pool uses least-privilege app role (DML only)
export const pool = new Pool({
  connectionString: runtimeConn,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'gabbar_api'
});

pool.on('error', (err) => {
  console.error('[DB Pool Error]', err.message);
});

/**
 * Runs an atomic PostgreSQL transaction with automatic ROLLBACK on any error.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.error('[DB Rollback Error]', rbErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Idempotent SQL migration runner using the admin connection (DDL-capable).
 */
export async function runMigrations() {
  const adminPool = new Pool({
    connectionString: adminConn,
    max: 2,
    connectionTimeoutMillis: 10_000,
    application_name: 'gabbar_migrator'
  });

  const client = await adminPool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const { rows: appliedRows } = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(appliedRows.map((r) => r.filename));

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`[Migrate] Applying ${file}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`[Migrate] Applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }

    // Apply DEFAULT_CAPITAL env override only on pristine setup if requested
    if (process.env.DEFAULT_CAPITAL) {
      const cap = Number(process.env.DEFAULT_CAPITAL);
      if (Number.isFinite(cap) && cap > 0) {
        await client.query(
          `INSERT INTO app_settings (key, value) VALUES ('account_capital', $1::jsonb)
           ON CONFLICT (key) DO NOTHING`,
          [JSON.stringify(cap)]
        );
      }
    }
  } finally {
    client.release();
    await adminPool.end();
  }
}
