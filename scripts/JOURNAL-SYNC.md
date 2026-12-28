# Journal sync upgrade

This installation uses one shared journal. Everyone with app access can see its trades, reviews and plans. Keep the app behind the existing private access boundary. This upgrade does not add user accounts.

## Deployment

1. Before deploying, take a verified backup of the running PostgreSQL database. On the existing Compose host, run `bash scripts/backup.sh` from the project root. Keep a copy of the verified dump outside the deployment. The helper uses the current Compose container and rotates local backups older than 14 days.
2. Deploy `src/`, `db/migrations/` and `public/` together. The server imports the shared setup and level rules from `public/js/setup.js` and `public/js/levels.js`. Keep private recordings, database dumps and environment files out of Git. If the admin password contains URI delimiters, supply its percent-encoded form as `POSTGRES_PASSWORD_URI` for the migration connection. Keep the original `POSTGRES_PASSWORD` for the database container.
3. Application startup applies `004_journal_sync.sql` in a transaction. It uses the configured migration role. Existing positions, executions, events, rewards and settings stay in place. Migration 004 explicitly grants table DML and sequence usage and read access to `gabbar_app` if present. The earlier schema needs the default table and sequence grants defined in `db/init/00_roles_and_extensions.sh`.
4. Confirm `/health` returns a connected database with at least four migrations. Verify old campaigns and their execution history before adding new entries.
5. Open the regular journal on the original browser and site address, including the same protocol and port. Visit the browser with the most recent goals and plans first. Repeat on other devices that hold local reviews. Check Goals → Review log and War Room → Battle plan.
6. Verify the journal from a second browser. Reload to pick up saves from another session. If a stale form is rejected, copy its draft before reloading.

## Data boundaries

- A browser imports its old reviews, personal goals, linked battle plans and audio preferences once per journal. The old local copy remains. Import receipts are written after commit. Conflicting goals, plans and preferences keep the database value. Reviews deduplicate by campaign, task and IST day. A mismatched symbol is skipped. A deleted campaign can retain its detached review history.
- The roadmap is derived from persisted reviews. XP and badge awards are separate. Historical trades retain their original checklists. Sizing snapshots start with new entries containing all 29 booleans and use portfolio limits at save time. Replaying a fill preserves the original snapshot.
- Replacements stay in IndexedDB in the browser where they were chosen. Only volume and hover preferences sync. Serve the six Opus files from EC2 Nginx at `/assets/themes/<skin>.webm`. When there is no playable local replacement, the player tries that static URL and falls back to synthesized ambience if it is unavailable. Return HTTP 404 for a missing file.
- If the application needs to be rolled back, retain the new tables and migration history. Avoid deleting volumes or restoring an older dump over new writes.

## Repeatable tests

Run `npm test` for accounting and setup tests.

For the integration test, install the locked Node dependencies. Provide an **empty, disposable** PostgreSQL database on 127.0.0.1 named `gabbar_test_*`. Set `GABBAR_TEST_DATABASE_URL` to its migration URL and optionally `GABBAR_TEST_RUNTIME_URL` to a DML-only role on the same database with the default privileges above. Run `node scripts/test-journal.mjs`. It boots a loopback-only app on port 4939 by default. Override with `GABBAR_TEST_PORT` if needed. The test leaves its fixtures in that disposable database for inspection.
