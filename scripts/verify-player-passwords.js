#!/usr/bin/env node
// Сверяет список паролей (stdin, формат «Логин — пароль», строка администратора «Админ: пароль»)
// с scrypt-хэшами users.json. Сами пароли не печатаются.
const fs = require("node:fs");
const crypto = require("node:crypto");

const usersFile = process.argv[2];
if (!usersFile) {
  console.error("Использование: ... | node scripts/verify-player-passwords.js <users.json>");
  process.exit(2);
}

const normalize = (value) => String(value || "").trim().toLocaleLowerCase("ru-RU");
const entries = [];
for (const line of fs.readFileSync(0, "utf8").split("\n")) {
  const player = line.match(/^(\S+)\s+\S\s+(\S+)\s*$/u);
  if (player) entries.push({ username: player[1], password: player[2], admin: false });
  const admin = line.match(/^(\S+):\s+(\S+)\s*$/u);
  if (admin) entries.push({ username: "admin", password: admin[2], admin: true });
}

const users = JSON.parse(fs.readFileSync(usersFile, "utf8")).users || [];
const report = { matched: [], mismatched: [], unknown: [] };
for (const entry of entries) {
  const user = users.find((candidate) => entry.admin
    ? candidate.role === "admin"
    : candidate.role === "user" && normalize(candidate.username) === normalize(entry.username));
  if (!user) {
    report.unknown.push(entry.username);
    continue;
  }
  const hash = crypto.scryptSync(entry.password, user.password.salt, 64);
  const expected = Buffer.from(user.password.hash, "base64url");
  const ok = hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
  (ok ? report.matched : report.mismatched).push(user.username);
}
const listed = new Set(entries.filter((entry) => !entry.admin).map((entry) => normalize(entry.username)));
const withoutPassword = users
  .filter((user) => user.role === "user" && !listed.has(normalize(user.username)))
  .map((user) => user.username);

console.log(`Совпало: ${report.matched.length} из ${entries.length}`);
if (report.mismatched.length) console.log(`Пароль устарел: ${report.mismatched.join(", ")}`);
if (report.unknown.length) console.log(`Нет в users.json: ${report.unknown.join(", ")}`);
if (withoutPassword.length) console.log(`В users.json, но нет в списке: ${withoutPassword.join(", ")}`);
