#!/usr/bin/env bash
set -euo pipefail

# Automated ACID-consistent PostgreSQL custom-format backup with 14-day retention
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="${PROJECT_DIR}/backups"
mkdir -p "$BACKUP_DIR"

# Load .env safely
set -a
source "${PROJECT_DIR}/.env"
set +a

STAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/gabbar_${STAMP}.dump"

echo "[Backup] Dumping PostgreSQL database '${POSTGRES_DB:-gabbar}'..."
docker exec gabbar-db pg_dump \
  -U "${POSTGRES_USER:-gabbar_admin}" \
  -d "${POSTGRES_DB:-gabbar}" \
  --format=custom \
  --compress=9 \
  --no-owner > "$OUT_FILE"

# Verify archive integrity via pg_restore --list
docker exec -i gabbar-db pg_restore --list < "$OUT_FILE" > /dev/null
SIZE="$(du -h "$OUT_FILE" | cut -f1)"
echo "[Backup] Verified OK: ${OUT_FILE} (${SIZE})"

# Retain last 14 backups locally
find "$BACKUP_DIR" -name 'gabbar_*.dump' -mtime +14 -delete
echo "[Backup] Retention cleanup complete."
