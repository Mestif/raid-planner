# Развёртывание

Production-схема:

- Nginx принимает HTTP/HTTPS и проксирует запросы и Socket.IO на `127.0.0.1:3001`.
- Node.js запускается через `systemd` от системного пользователя `wowplanner`.
- Код хранится в `/opt/wow-raid-planner`.
- Постоянные данные хранятся отдельно в `/var/lib/wow-raid-planner`.
- Бэкапы создаются в `/var/backups/wow-raid-planner`.

## Обновление

Все изменения сначала делаются и проверяются локально. Деплой запускается из корня проекта; адрес сервера обязателен, значения по умолчанию нет:

```bash
WOW_DEPLOY_REMOTE=root@SERVER npm run deploy
```

Скрипт выполняет тесты и production-сборку, создаёт бэкап текущего состояния сервера, загружает код без `server/data`, устанавливает production-зависимости и перезапускает сервис.

При необходимости параметры можно переопределить:

```bash
WOW_DEPLOY_REMOTE=root@SERVER \
WOW_DEPLOY_SSH_KEY="$HOME/.ssh/id_ed25519" \
npm run deploy
```

## Бэкап по запросу

```bash
WOW_DEPLOY_REMOTE=root@SERVER npm run backup:server
```

Команда создаёт согласованный архив на VPS и скачивает копию в локальный каталог `server/data/server-backups`. Оба архива доступны только владельцу.

Архив содержит:

- согласованный SQLite-снимок со всеми досками, персонажами, раскладами, расписанием, настройками и историей;
- пользователей и хэши паролей;
- `session-secret`;
- конфигурацию Nginx и `systemd`;
- контрольные суммы и результат `PRAGMA integrity_check`.

## Безопасность

- `deploy/wow-raid-planner.service` задаёт `TRUST_PROXY=1`: приложение доверяет `X-Forwarded-For` только от одного прокси (Nginx). Без этой переменной ограничение попыток входа за Nginx считало бы всех клиентов одним IP. При запуске без прокси переменную не задавайте: тогда подменённый `X-Forwarded-For` игнорируется.
- Без домена приложение работает по HTTP, и пароли с cookie сессии передаются открытым текстом. Для реальной эксплуатации включите HTTPS в Nginx (например, через certbot); cookie сессии автоматически получит флаг `Secure`.
- Пароль от администратора всегда временный: при первом входе участник обязан задать свой, после чего его пароль не знает никто, кроме него. Список временных паролей для раздачи — только в Связке ключей; когда все сменят пароли (в админке нет отметок «временный пароль»), список можно удалить: `security delete-generic-password -s wow-raid-planner.player-passwords`.
- Пароли игроков в открытом виде не хранятся ни в проекте, ни на сервере: только в Связке ключей macOS (`npm run passwords:show`, `npm run passwords:import -- <файл>`, `npm run passwords:verify -- <users.json>`). Сервер использует только scrypt-хэши из `users.json`. `deploy.sh` и скрипты бэкапа исключают `USER_PASSWORDS*`, `.env*` и `*.command`.
- Локальный запуск (`npm run local:start`) не публикует в Discord, даже если в копии данных есть боевой вебхук; включить можно явно: `WOW_LOCAL_DISCORD=enabled`.
- Сервер отдаёт `X-Content-Type-Options`, `X-Frame-Options: DENY` и `frame-ancestors 'none'`. Полный CSP (Wowhead-тултипы, иконки Blizzard) включать вместе с HTTPS.
- Локальный консистентный снимок данных без остановки сервера: `npm run backup:data` (`planner.sqlite`, `users.json`, `session-secret` в `server/data/backups/<время>/`).

## Проверка

```bash
systemctl status wow-raid-planner
journalctl -u wow-raid-planner -n 100 --no-pager
nginx -t
curl -I http://127.0.0.1:3001/
```

