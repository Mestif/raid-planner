#!/usr/bin/env bash

set -euo pipefail

APP_DIR="${WOW_APP_DIR:-/opt/wow-raid-planner}"
DATA_DIR="${WOW_DATA_DIR:-/var/lib/wow-raid-planner}"
BACKUP_DIR="${WOW_BACKUP_DIR:-/var/backups/wow-raid-planner}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="$(mktemp -d)"
SNAPSHOT_DIR="$WORK_DIR/wow-raid-planner-$TIMESTAMP"
ARCHIVE="$BACKUP_DIR/wow-raid-planner-$TIMESTAMP.tar.gz"

cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

install -d -m 700 "$BACKUP_DIR"
install -d -m 700 "$SNAPSHOT_DIR/data" "$SNAPSHOT_DIR/config"

if [[ ! -f "$DATA_DIR/planner.sqlite" ]]; then
  echo "Database not found: $DATA_DIR/planner.sqlite" >&2
  exit 1
fi

sqlite3 "$DATA_DIR/planner.sqlite" ".timeout 10000" ".backup '$SNAPSHOT_DIR/data/planner.sqlite'"

for file in users.json session-secret discord-webhook-url layout.json schedule.json settings.json; do
  if [[ -f "$DATA_DIR/$file" ]]; then
    install -m 600 "$DATA_DIR/$file" "$SNAPSHOT_DIR/data/$file"
  fi
done

if [[ -f /etc/systemd/system/wow-raid-planner.service ]]; then
  install -m 600 /etc/systemd/system/wow-raid-planner.service "$SNAPSHOT_DIR/config/"
fi
if [[ -f /etc/nginx/sites-available/wow-raid-planner ]]; then
  install -m 600 /etc/nginx/sites-available/wow-raid-planner "$SNAPSHOT_DIR/config/nginx-wow-raid-planner.conf"
fi

{
  echo "created_utc=$TIMESTAMP"
  echo "hostname=$(hostname)"
  echo "app_dir=$APP_DIR"
  echo "data_dir=$DATA_DIR"
  if [[ -f "$APP_DIR/VERSION" ]]; then
    echo "app_version=$(tr -d '\r\n' < "$APP_DIR/VERSION")"
  fi
  if [[ -f "$APP_DIR/package.json" ]]; then
    echo "package_version=$(node -p "require('$APP_DIR/package.json').version")"
  fi
  echo "database_integrity=$(sqlite3 "$SNAPSHOT_DIR/data/planner.sqlite" 'PRAGMA integrity_check;')"
} > "$SNAPSHOT_DIR/manifest.txt"

(
  cd "$SNAPSHOT_DIR"
  find . -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
)

tar -C "$WORK_DIR" -czf "$ARCHIVE" "$(basename "$SNAPSHOT_DIR")"
chmod 600 "$ARCHIVE"

echo "$ARCHIVE"
