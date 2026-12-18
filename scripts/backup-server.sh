#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Адрес сервера задаётся явно: старый VPS уничтожен, а IP по умолчанию мог бы достаться чужому хосту.
REMOTE="${WOW_DEPLOY_REMOTE:?Задайте WOW_DEPLOY_REMOTE, например root@203.0.113.10}"
REMOTE_DIR="${WOW_DEPLOY_DIR:-/opt/wow-raid-planner}"
SSH_KEY="${WOW_DEPLOY_SSH_KEY:-$HOME/.ssh/id_ed25519}"
LOCAL_BACKUP_DIR="${WOW_LOCAL_BACKUP_DIR:-$ROOT/server/data/server-backups}"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes)

install -d -m 700 "$LOCAL_BACKUP_DIR"

echo "Creating consistent server snapshot..."
REMOTE_ARCHIVE="$("${SSH[@]}" "$REMOTE" "$REMOTE_DIR/scripts/server-backup.sh")"
ARCHIVE_NAME="$(basename "$REMOTE_ARCHIVE")"
LOCAL_ARCHIVE="$LOCAL_BACKUP_DIR/$ARCHIVE_NAME"

echo "Downloading $ARCHIVE_NAME..."
scp -i "$SSH_KEY" -o BatchMode=yes "$REMOTE:$REMOTE_ARCHIVE" "$LOCAL_ARCHIVE"
chmod 600 "$LOCAL_ARCHIVE"

echo "Checking downloaded archive..."
tar -tzf "$LOCAL_ARCHIVE" >/dev/null

echo "$LOCAL_ARCHIVE"
