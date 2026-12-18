#!/usr/bin/env node
/**
 * Консистентный снапшот рабочих данных: planner.sqlite (через VACUUM INTO — безопасно при
 * работающем сервере в режиме WAL), users.json и session-secret.
 *
 * Запуск: node scripts/backup-data.js [--data-dir server/data] [--out путь/к/папке]
 * По умолчанию: server/data -> server/data/backups/<timestamp>/
 * Скрипт самодостаточен (только встроенные модули), поэтому deploy.sh передаёт его на сервер через stdin.
 */

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const root = path.resolve(__dirname, "..");
const dataDir = path.resolve(argument("--data-dir", process.env.WOW_DATA_DIR || path.join(root, "server", "data")));
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.resolve(argument("--out", path.join(dataDir, "backups", timestamp)));

const databaseFile = path.join(dataDir, "planner.sqlite");
if (!fs.existsSync(databaseFile)) {
  console.error(`Нет базы данных: ${databaseFile}`);
  process.exit(1);
}
if (fs.existsSync(outDir) && fs.readdirSync(outDir).length > 0) {
  console.error(`Папка бэкапа уже существует и не пуста: ${outDir}`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });

const snapshotFile = path.join(outDir, "planner.sqlite");
const database = new DatabaseSync(databaseFile, { readOnly: true });
try {
  database.prepare("VACUUM INTO ?").run(snapshotFile);
} finally {
  database.close();
}

const check = new DatabaseSync(snapshotFile, { readOnly: true });
try {
  const integrity = check.prepare("PRAGMA integrity_check").get();
  const status = integrity && Object.values(integrity)[0];
  if (status !== "ok") throw new Error(`integrity_check: ${status}`);
} finally {
  check.close();
}

fs.chmodSync(snapshotFile, 0o600);
const copied = ["planner.sqlite"];
for (const name of ["users.json", "session-secret"]) {
  const source = path.join(dataDir, name);
  if (!fs.existsSync(source)) continue;
  fs.copyFileSync(source, path.join(outDir, name));
  fs.chmodSync(path.join(outDir, name), 0o600);
  copied.push(name);
}

console.log(`Бэкап готов: ${outDir} (${copied.join(", ")})`);
