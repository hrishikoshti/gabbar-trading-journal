import { runMigrations } from './db.js';

runMigrations()
  .then(() => {
    console.log('[Migrate] All migrations up to date.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[Migrate] Fatal error:', err);
    process.exit(1);
  });
