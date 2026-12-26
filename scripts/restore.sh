#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: ./scripts/restore.sh backups/gabbar_YYYYMMDD_HHMMSS.dump"
  exit 1
fi

DUMP_FILE="$1"
test -f "$DUMP_FILE" || { echo "File not found: $DUMP_FILE"; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
set -a
source "${PROJECT_DIR}/.env"
set +a

echo "WARNING: This will overwrite database '${POSTGRES_DB:-gabbar}' with '${DUMP_FILE}'."
read -r -p "Type RESTORE to continue: " CONFIRM
[ "$CONFIRM" = "RESTORE" ] || { echo "Aborted."; exit 1; }

docker exec -i gabbar-db pg_restore \
  -U "${POSTGRES_USER:-gabbar_admin}" \
  -d "${POSTGRES_DB:-gabbar}" \
  --clean --if-exists --no-owner < "$DUMP_FILE"

echo "[Restore] Complete. Restarting gabbar container..."
docker compose -f "${PROJECT_DIR}/docker-compose.yml" restart gabbar
