#!/usr/bin/env bash
# Пароли игроков в открытом виде хранятся только в Связке ключей macOS (login keychain),
# а не в файлах проекта. Сервер их не использует: в users.json лежат только scrypt-хэши.
#
#   npm run passwords:show                 — вывести список в терминал
#   npm run passwords:import -- <файл>     — сохранить/заменить список из файла (файл потом удалите сами)
#   npm run passwords:verify -- <users.json> — сверить список с хэшами (пароли не выводятся)
#   npm run passwords:reset-all -- <users.json> — выдать всем участникам временные пароли

set -euo pipefail

SERVICE="wow-raid-planner.player-passwords"
ACCOUNT="USER_PASSWORDS.txt"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

read_secret() {
  local raw
  raw="$(security find-generic-password -s "$SERVICE" -a "$ACCOUNT" -w)"
  # Многострочный секрет security отдаёт в hex.
  if [[ "$raw" =~ ^[0-9a-fA-F]+$ ]] && (( ${#raw} % 2 == 0 )); then
    printf '%s' "$raw" | xxd -r -p
  else
    printf '%s\n' "$raw"
  fi
}

case "${1:-}" in
  show)
    read_secret
    ;;
  import)
    file="${2:?Укажите файл: npm run passwords:import -- <файл>}"
    hex="$(xxd -p "$file" | tr -d '\n')"
    # Секрет передаётся через stdin, а не аргументом команды (не виден в списке процессов).
    printf 'add-generic-password -U -s "%s" -a "%s" -l "WoW Raid Planner: пароли игроков" -X %s\n' \
      "$SERVICE" "$ACCOUNT" "$hex" | security -i >/dev/null
    unset hex
    if [[ "$(read_secret | shasum -a 256)" == "$(shasum -a 256 < "$file")" ]]; then
      echo "Сохранено в Связку ключей. Проверка чтения пройдена; исходный файл можно удалить."
    else
      echo "Ошибка: прочитанное из Связки ключей не совпадает с файлом" >&2
      exit 1
    fi
    ;;
  verify)
    users="${2:?Укажите users.json}"
    read_secret | node "$ROOT/scripts/verify-player-passwords.js" "$users"
    ;;
  *)
    echo "Использование: $0 show | import <файл> | verify <users.json>" >&2
    exit 2
    ;;
esac
