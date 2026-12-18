#!/usr/bin/env node
// Выдаёт всем участникам (role: user) временные пароли: при следующем входе каждый обязан задать свой.
//   npm run passwords:reset-all -- <users.json>
// Порядок безопасен: сначала новый список сохраняется в Связку ключей macOS и проверяется чтением,
// только потом в users.json пишутся хэши. Пароли в терминал не выводятся; раздать их:
// npm run passwords:show. Строка администратора в списке сохраняется, пароль админа не меняется.
const crypto = require("node:crypto");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const SERVICE = "wow-raid-planner.player-passwords";
const ACCOUNT = "USER_PASSWORDS.txt";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

const usersFile = process.argv[2];
if (!usersFile) {
  console.error("Использование: npm run passwords:reset-all -- <users.json>");
  process.exit(2);
}
process.env.WOW_USERS_FILE = path.resolve(usersFile);
const { createPasswordRecord, readUsers, writeUsers } = require("../server/auth");

function temporaryPassword() {
  // 12 символов без похожих букв, группами по 4: ~59 бит, легко продиктовать.
  const chars = [];
  while (chars.length < 12) {
    const byte = crypto.randomBytes(1)[0];
    if (byte < 248) chars.push(ALPHABET[byte % ALPHABET.length]);
  }
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
}

function readKeychainList() {
  try {
    const raw = execFileSync("security", ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
    return /^[0-9a-f]+$/i.test(raw) && raw.length % 2 === 0 ? Buffer.from(raw, "hex").toString("utf8") : raw;
  } catch {
    return "";
  }
}

function writeKeychainList(text) {
  const hex = Buffer.from(text, "utf8").toString("hex");
  // Секрет уходит в security через stdin, а не аргументом (не виден в списке процессов).
  const result = spawnSync("security", ["-i"], {
    input: `add-generic-password -U -s "${SERVICE}" -a "${ACCOUNT}" -l "WoW Raid Planner: пароли игроков" -X ${hex}\n`,
    stdio: ["pipe", "ignore", "pipe"]
  });
  if (result.status !== 0) throw new Error(`security -i завершился с кодом ${result.status}`);
  if (readKeychainList() !== text) throw new Error("Список в Связке ключей не совпал после записи");
}

const users = readUsers();
const players = users.filter((user) => user.role === "user");
if (players.length === 0) {
  console.log("Участников нет — сбрасывать нечего.");
  process.exit(0);
}
const badName = players.find((user) => /\s/.test(user.username));
if (badName) throw new Error(`Логин с пробелом не поместится в формат списка: ${badName.username}`);

const previousList = readKeychainList();
const adminLine = previousList.split("\n").find((line) => /^\S+:\s+\S+\s*$/.test(line));
const issued = new Map(players.map((user) => [user.username, temporaryPassword()]));
const width = Math.max(...players.map((user) => user.username.length));
const today = new Date().toISOString().slice(0, 10);
const list = [
  `Временные пароли участников (выданы ${today}). При первом входе каждый задаёт свой пароль.`,
  "========================================================",
  ...(adminLine ? [adminLine] : []),
  "",
  "Логин — временный пароль:",
  "-----------------------------",
  ...[...issued].sort(([left], [right]) => left.localeCompare(right, "ru"))
    .map(([username, password]) => `${username.padEnd(width)} — ${password}`),
  ""
].join("\n");

writeKeychainList(list);

const nextUsers = users.map((user) => user.role !== "user" ? user : {
  ...user,
  sessionVersion: Number(user.sessionVersion || 0) + 1,
  mustChangePassword: true,
  password: createPasswordRecord(issued.get(user.username))
});
writeUsers(nextUsers);

console.log(`Временные пароли выданы: ${issued.size} участникам. Активные сессии участников завершены.`);
console.log("Список в Связке ключей: npm run passwords:show");
