#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${WOW_APP_DIR:-/opt/wow-raid-planner}"
DATA_DIR="${WOW_DATA_DIR:-/var/lib/wow-raid-planner}"
BACKUP_DIR="${WOW_BACKUP_DIR:-/var/backups/wow-raid-planner}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="$(mktemp -d)"
BUNDLE_NAME="wow-planner-migration-$STAMP"
SNAPSHOT_DIR="$WORK_DIR/$BUNDLE_NAME"
ARCHIVE="$BACKUP_DIR/$BUNDLE_NAME.tar.gz"
SERVICE_STOPPED=0

cleanup() {
  if [[ "$SERVICE_STOPPED" == 1 ]]; then systemctl start wow-raid-planner; fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

[[ -f "$DATA_DIR/planner.sqlite" ]] || { echo "Database not found" >&2; exit 1; }
install -d -m 700 "$BACKUP_DIR" "$SNAPSHOT_DIR/data" "$SNAPSHOT_DIR/application" "$SNAPSHOT_DIR/config"

# Freeze both SQLite and user/config files at the same point in time.
if systemctl is-active --quiet wow-raid-planner; then
  systemctl stop wow-raid-planner
  SERVICE_STOPPED=1
fi
sqlite3 "$DATA_DIR/planner.sqlite" ".timeout 10000" ".backup '$SNAPSHOT_DIR/data/planner.sqlite'"
tar -C "$DATA_DIR" --exclude='./planner.sqlite' --exclude='./planner.sqlite-wal' --exclude='./planner.sqlite-shm' -cf - . \
  | tar -C "$SNAPSHOT_DIR/data" -xf -
if [[ "$SERVICE_STOPPED" == 1 ]]; then
  systemctl start wow-raid-planner
  SERVICE_STOPPED=0
fi

tar -C "$APP_DIR" --exclude='./node_modules' --exclude='./.git' --exclude='./server/data' --exclude='./USER_PASSWORDS*' --exclude='./.env' --exclude='./.env.*' -cf - . \
  | tar -C "$SNAPSHOT_DIR/application" -xf -
for source in /etc/nginx /etc/letsencrypt /etc/systemd/system/wow-raid-planner.service \
  /etc/systemd/system/wow-raid-planner.service.d /etc/default/wow-raid-planner /etc/wow-raid-planner; do
  if [[ -e "$source" ]]; then cp -a --parents "$source" "$SNAPSHOT_DIR/config/"; fi
done

[[ "$(sqlite3 "$SNAPSHOT_DIR/data/planner.sqlite" 'PRAGMA integrity_check;')" == ok ]] \
  || { echo "SQLite integrity check failed" >&2; exit 1; }
node - "$SNAPSHOT_DIR" <<'NODE'
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const root = process.argv[2];
const database = new DatabaseSync(path.join(root, "data/planner.sqlite"), { readOnly: true });
const row = database.prepare("SELECT json FROM layout_state WHERE id = 1").get();
if (!row) throw new Error("Missing layout");
const state = JSON.parse(row.json);
const users = JSON.parse(fs.readFileSync(path.join(root, "data/users.json"), "utf8")).users;
const summary = {
  createdAt: new Date().toISOString(),
  layoutVersion: state.version,
  accounts: state.accounts.length,
  characters: state.players.length,
  users: users.length,
  boards: state.boards.map((board) => ({
    id: board.id, name: board.name,
    raids: state.raids.filter((raid) => raid.tier === board.id).map((raid) => ({
      id: raid.id, name: raid.name,
      characters: [...raid.tanks, ...raid.damagers, ...raid.healers].filter(Boolean).length
    }))
  })),
  catalogs: database.prepare("SELECT COUNT(*) AS count FROM loot_catalog_versions").get().count,
  integrity: "ok"
};
fs.writeFileSync(path.join(root, "snapshot-summary.json"), JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });
database.close();
NODE
{
  echo "created_utc=$STAMP"
  echo "node=$(node --version)"
  echo "npm=$(npm --version)"
  echo "database_integrity=ok"
  uname -a
  cat /etc/os-release
} > "$SNAPSHOT_DIR/environment.txt"

find "$SNAPSHOT_DIR" -type d -exec chmod 700 {} +
(cd "$SNAPSHOT_DIR" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
tar -C "$WORK_DIR" -czf "$ARCHIVE" "$BUNDLE_NAME"
chmod 600 "$ARCHIVE"
echo "$ARCHIVE"
