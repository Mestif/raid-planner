#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Адрес сервера задаётся явно: старый VPS уничтожен, а IP по умолчанию мог бы достаться чужому хосту.
REMOTE="${WOW_DEPLOY_REMOTE:?Задайте WOW_DEPLOY_REMOTE, например root@203.0.113.10}"
REMOTE_DIR="${WOW_DEPLOY_DIR:-/opt/wow-raid-planner}"
SSH_KEY="${WOW_DEPLOY_SSH_KEY:-$HOME/.ssh/id_ed25519}"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes)
RSYNC_SSH="ssh -i $SSH_KEY -o BatchMode=yes"

echo "Running local tests..."
cd "$ROOT"
npm test

echo "Building production assets..."
npm run build

echo "Creating server backup..."
"${SSH[@]}" "$REMOTE" \
  "if systemctl is-active --quiet wow-raid-planner && [[ -x '$REMOTE_DIR/scripts/server-backup.sh' ]]; then '$REMOTE_DIR/scripts/server-backup.sh'; fi"

echo "Uploading application..."
# Секреты и локальные файлы на сервер не отправляются (раньше туда уезжал USER_PASSWORDS.txt).
rsync -az --delete \
  --exclude=.git \
  --exclude=node_modules \
  --exclude=server/data \
  --exclude=dist \
  --exclude='*.log' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='USER_PASSWORDS*' \
  --exclude='*.command' \
  --exclude='.DS_Store' \
  --exclude='.claude' \
  -e "$RSYNC_SSH" \
  "$ROOT/" "$REMOTE:$REMOTE_DIR/"

# Vite embeds hashed worker URLs in the already loaded application bundle. Keep
# older assets briefly so browser tabs opened before a deployment keep working.
rsync -az \
  -e "$RSYNC_SSH" \
  "$ROOT/dist/" "$REMOTE:$REMOTE_DIR/dist/"

echo "Installing production dependencies and restarting..."
"${SSH[@]}" "$REMOTE" \
  "cd '$REMOTE_DIR' && npm ci --omit=dev && find '$REMOTE_DIR/dist/assets' -type f -mtime +14 -delete && chown -R wowplanner:wowplanner '$REMOTE_DIR' && systemctl restart wow-raid-planner"

echo "Checking server..."
"${SSH[@]}" "$REMOTE" \
  "for attempt in {1..15}; do if systemctl is-active --quiet wow-raid-planner && curl --fail --silent http://127.0.0.1:3001/ >/dev/null; then exit 0; fi; sleep 1; done; systemctl status wow-raid-planner --no-pager -l; exit 1"

echo "Deployment complete: $REMOTE"
