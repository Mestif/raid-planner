#!/usr/bin/env bash
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="$ROOT/server/data/local-current"
BACKUP_DIR="$ROOT/server/data/local-backups"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BUNDLE_NAME="wow-planner-local-$STAMP"
WORK_DIR="$(mktemp -d)"
SNAPSHOT_DIR="$WORK_DIR/$BUNDLE_NAME"
RESTART=0

cleanup() {
  if [[ "$RESTART" == 1 ]]; then node "$ROOT/scripts/local-server.js" start; fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

[[ -f "$DATA_DIR/planner.sqlite" ]] || { echo "Local database not found" >&2; exit 1; }
command -v sqlite3 >/dev/null
mkdir -p "$BACKUP_DIR" "$SNAPSHOT_DIR/data" "$SNAPSHOT_DIR/application"

# Pause writes to keep the database, users and settings in one consistent snapshot.
if [[ "$(node "$ROOT/scripts/local-server.js" status)" == "Local planner is running:"* ]]; then
  RESTART=1
  node "$ROOT/scripts/local-server.js" stop
fi
sqlite3 "$DATA_DIR/planner.sqlite" ".timeout 10000" ".backup '$SNAPSHOT_DIR/data/planner.sqlite'"
tar -C "$DATA_DIR" --exclude='./planner.sqlite' --exclude='./planner.sqlite-wal' --exclude='./planner.sqlite-shm' -cf - . \
  | tar -C "$SNAPSHOT_DIR/data" -xf -
if [[ "$RESTART" == 1 ]]; then
  node "$ROOT/scripts/local-server.js" start
  RESTART=0
fi

sqlite3 "$SNAPSHOT_DIR/data/planner.sqlite" 'PRAGMA journal_mode=DELETE;' >/dev/null
[[ "$(sqlite3 "$SNAPSHOT_DIR/data/planner.sqlite" 'PRAGMA integrity_check;')" == ok ]] \
  || { echo "SQLite integrity check failed" >&2; exit 1; }
COPYFILE_DISABLE=1 tar -C "$ROOT" --exclude='./node_modules' --exclude='./.git' --exclude='./server/data' --exclude='./USER_PASSWORDS*' --exclude='./.env' --exclude='./.env.*' -cf - . \
  | tar -C "$SNAPSHOT_DIR/application" -xf -
printf 'created_utc=%s\nnode=%s\ndatabase_integrity=ok\nsource=local-current\n' \
  "$STAMP" "$(node --version)" > "$SNAPSHOT_DIR/environment.txt"
(cd "$SNAPSHOT_DIR" && find . -type f ! -name SHA256SUMS -print0 | xargs -0 shasum -a 256 > SHA256SUMS)
COPYFILE_DISABLE=1 tar -C "$WORK_DIR" -czf "$BACKUP_DIR/$BUNDLE_NAME.tar.gz" "$BUNDLE_NAME"
shasum -a 256 "$BACKUP_DIR/$BUNDLE_NAME.tar.gz" > "$BACKUP_DIR/$BUNDLE_NAME.tar.gz.sha256"
echo "Backup saved: $BACKUP_DIR/$BUNDLE_NAME.tar.gz"
