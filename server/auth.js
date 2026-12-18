const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.WOW_DATA_DIR
  ? path.resolve(process.env.WOW_DATA_DIR)
  : path.join(__dirname, "data");
const USERS_FILE = process.env.WOW_USERS_FILE || path.join(DATA_DIR, "users.json");
const SESSION_SECRET_FILE = process.env.WOW_SESSION_SECRET_FILE || path.join(DATA_DIR, "session-secret");
const { isBoardLocked } = require("../.server-dist/shared/domain.js");

const COOKIE_NAME = "wow_split_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeUsername(value) {
  return String(value || "").trim().toLocaleLowerCase("ru-RU");
}

function normalizeRosterAccountId(value) {
  const accountId = typeof value === "string" ? value.trim() : "";
  return accountId && accountId.length <= 160 ? accountId : null;
}

// users.json читается на каждый запрос (проверка сессии), поэтому держим разобранную копию
// и перечитываем файл только при смене inode/mtime/size — так видны и правки из manage-users.js.
let usersCache = null;

function loadUsersFromDisk() {
  let stat;
  try {
    stat = fs.statSync(USERS_FILE);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      usersCache = null;
      return [];
    }
    throw error;
  }
  const stamp = `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
  if (usersCache && usersCache.stamp === stamp) return usersCache.users;
  const parsed = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  const users = !parsed || !Array.isArray(parsed.users) ? [] : parsed.users.filter(
    (user) => user && typeof user.username === "string" && typeof user.role === "string" &&
      user.password && typeof user.password.salt === "string" && typeof user.password.hash === "string"
  );
  usersCache = { stamp, users };
  return users;
}

function readUsers() {
  // Вызывающий код меняет массив и подменяет записи — отдаём независимую копию кэша.
  return structuredClone(loadUsersFromDisk());
}

function writeUsers(users) {
  fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
  const temporaryFile = `${USERS_FILE}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(temporaryFile, `${JSON.stringify({ version: 3, users }, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600
  });
  fs.renameSync(temporaryFile, USERS_FILE);
  fs.chmodSync(USERS_FILE, 0o600);
  usersCache = null;
}

function actorFromUser(user) {
  const rosterAccountId = normalizeRosterAccountId(user?.rosterAccountId);
  return {
    role: user.role,
    username: user.username,
    ...(rosterAccountId ? { rosterAccountId } : {}),
    // Временный пароль (выдан админом): до смены доступны только сессия, смена пароля и выход.
    ...(user.mustChangePassword === true ? { mustChangePassword: true } : {})
  };
}

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;

function validNewPassword(value) {
  return typeof value === "string" && value.length >= PASSWORD_MIN_LENGTH && value.length <= PASSWORD_MAX_LENGTH;
}

function createPasswordRecord(password) {
  const salt = crypto.randomBytes(24).toString("base64url");
  return { salt, hash: hashPassword(password, salt) };
}

// Смена собственного пароля: нужен текущий (в том числе временный) пароль.
// Снимает флаг mustChangePassword и завершает все остальные сессии пользователя.
function changeOwnPassword(actor, currentPassword, newPassword) {
  if (!actor) return { ok: false, status: 401, error: "Authentication required" };
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return { ok: false, status: 400, error: "Укажите текущий и новый пароль" };
  }
  if (!validNewPassword(newPassword)) {
    return { ok: false, status: 400, error: `Новый пароль должен содержать ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} символов` };
  }
  if (newPassword === currentPassword) {
    return { ok: false, status: 400, error: "Новый пароль должен отличаться от текущего" };
  }
  if (normalizeUsername(newPassword).includes(normalizeUsername(actor.username)) && normalizeUsername(actor.username).length >= 3) {
    return { ok: false, status: 400, error: "Пароль не должен содержать логин" };
  }
  const users = readUsers();
  const index = users.findIndex(
    (user) => user.role === actor.role && normalizeUsername(user.username) === normalizeUsername(actor.username)
  );
  if (index < 0) return { ok: false, status: 401, error: "Authentication required" };
  if (!verifyPassword(currentPassword, users[index].password)) {
    return { ok: false, status: 403, error: "Текущий пароль неверен" };
  }
  const { mustChangePassword: _cleared, ...rest } = users[index];
  users[index] = {
    ...rest,
    sessionVersion: Number(users[index].sessionVersion || 0) + 1,
    password: createPasswordRecord(newPassword)
  };
  writeUsers(users);
  return { ok: true, user: actorFromUser(users[index]) };
}

function findStoredUser(actor) {
  if (!actor || actor.role !== "user") return null;
  return readUsers().find(
    (candidate) => candidate.role === "user" &&
      normalizeUsername(candidate.username) === normalizeUsername(actor.username)
  ) || null;
}

function actorRosterAccountId(actor) {
  const storedUser = findStoredUser(actor);
  return normalizeRosterAccountId(storedUser ? storedUser.rosterAccountId : actor?.rosterAccountId);
}

function rosterAccountClaimedByAnother(actor, accountId) {
  const normalizedUsername = normalizeUsername(actor?.username);
  return readUsers().some(
    (user) => user.role === "user" &&
      normalizeUsername(user.username) !== normalizedUsername &&
      normalizeRosterAccountId(user.rosterAccountId) === accountId
  );
}

function setUserRosterAccount(username, rosterAccountId, options = {}) {
  const normalizedUsername = normalizeUsername(username);
  const normalizedAccountId = normalizeRosterAccountId(rosterAccountId);
  const users = readUsers();
  const index = users.findIndex(
    (user) => user.role === "user" && normalizeUsername(user.username) === normalizedUsername
  );
  if (index < 0) return { ok: false, error: "Пользователь не найден" };
  if (normalizedAccountId && users.some(
    (user, candidateIndex) => candidateIndex !== index &&
      user.role === "user" && normalizeRosterAccountId(user.rosterAccountId) === normalizedAccountId
  )) {
    return { ok: false, error: "Эта запись ростера уже привязана к другому пользователю" };
  }

  const previousAccountId = normalizeRosterAccountId(users[index].rosterAccountId);
  users[index] = {
    ...users[index],
    rosterAccountId: normalizedAccountId,
    sessionVersion: Number(users[index].sessionVersion || 0) +
      (options.invalidateSessions && previousAccountId !== normalizedAccountId ? 1 : 0)
  };
  writeUsers(users);
  return { ok: true, user: actorFromUser(users[index]) };
}

function migrateUserRosterLinks(layout) {
  const accounts = Array.isArray(layout?.accounts) ? layout.accounts : [];
  if (accounts.length === 0) return 0;
  const users = readUsers();
  const claimedAccountIds = new Set(
    users.map((user) => normalizeRosterAccountId(user.rosterAccountId)).filter(Boolean)
  );
  const accountsByNickname = new Map();
  for (const account of accounts) {
    if (!account || typeof account.id !== "string") continue;
    const nickname = normalizeUsername(account.nickname);
    if (!nickname) continue;
    const matches = accountsByNickname.get(nickname) || [];
    matches.push(account.id);
    accountsByNickname.set(nickname, matches);
  }

  let migrated = 0;
  for (let index = 0; index < users.length; index += 1) {
    const user = users[index];
    if (user.role !== "user" || normalizeRosterAccountId(user.rosterAccountId)) continue;
    const matches = accountsByNickname.get(normalizeUsername(user.username)) || [];
    if (matches.length !== 1 || claimedAccountIds.has(matches[0])) continue;
    users[index] = { ...user, rosterAccountId: matches[0] };
    claimedAccountIds.add(matches[0]);
    migrated += 1;
  }
  if (migrated > 0) writeUsers(users);
  return migrated;
}

let sessionSecretCache = null;

// Секрет загружается один раз за процесс; для ротации замените файл и перезапустите сервер.
function ensureSessionSecret() {
  if (sessionSecretCache) return sessionSecretCache;
  sessionSecretCache = loadOrCreateSessionSecret();
  return sessionSecretCache;
}

function loadOrCreateSessionSecret() {
  fs.mkdirSync(path.dirname(SESSION_SECRET_FILE), { recursive: true });
  try {
    const existing = fs.readFileSync(SESSION_SECRET_FILE, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch (error) {
    if (!error || error.code !== "ENOENT") throw error;
  }
  const secret = crypto.randomBytes(48).toString("base64url");
  fs.writeFileSync(SESSION_SECRET_FILE, secret, { encoding: "utf8", mode: 0o600 });
  return secret;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString("base64url");
}

function verifyPassword(password, passwordRecord) {
  try {
    const actual = Buffer.from(hashPassword(password, passwordRecord.salt), "base64url");
    const expected = Buffer.from(passwordRecord.hash, "base64url");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

function signPayload(encodedPayload) {
  return crypto.createHmac("sha256", ensureSessionSecret()).update(encodedPayload).digest("base64url");
}

function createSessionToken(user) {
  const storedUser = readUsers().find(
    (candidate) => candidate.role === user.role && normalizeUsername(candidate.username) === normalizeUsername(user.username)
  );
  const payload = Buffer.from(JSON.stringify({
    sub: user.username,
    role: user.role,
    ver: Number(storedUser?.sessionVersion || 0),
    exp: Date.now() + SESSION_TTL_MS
  })).toString("base64url");
  return `${payload}.${signPayload(payload)}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(signPayload(payload), "base64url");
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || !["admin", "user"].includes(parsed.role) || typeof parsed.sub !== "string" || parsed.exp <= Date.now()) {
      return null;
    }
    const user = readUsers().find(
      (candidate) => candidate.role === parsed.role && normalizeUsername(candidate.username) === normalizeUsername(parsed.sub)
    );
    if (!user) return null;
    if (Number(parsed.ver || 0) !== Number(user.sessionVersion || 0)) return null;
    return actorFromUser(user);
  } catch {
    return null;
  }
}

function actorFromCookieHeader(cookieHeader) {
  return verifySessionToken(parseCookies(cookieHeader)[COOKIE_NAME]);
}

// Для несуществующего логина всё равно считаем scrypt: иначе по времени ответа видно, какие логины есть.
const DUMMY_PASSWORD_RECORD = { salt: "timing-equalizer", hash: "" };

function authenticate(role, username, password) {
  const normalizedRole = role === "admin" ? "admin" : role === "user" ? "user" : null;
  if (!normalizedRole || typeof password !== "string" || password.length > 256) return null;
  const lookupName = normalizedRole === "admin" ? "admin" : normalizeUsername(username);
  const user = readUsers().find(
    (candidate) => candidate.role === normalizedRole && normalizeUsername(candidate.username) === lookupName
  );
  if (!user) {
    verifyPassword(password, DUMMY_PASSWORD_RECORD);
    return null;
  }
  if (!verifyPassword(password, user.password)) return null;
  return actorFromUser(user);
}

function cookieOptions(req) {
  const secure = req.secure || req.get("x-forwarded-proto") === "https";
  return [
    `${COOKIE_NAME}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    secure ? "Secure" : null
  ].filter(Boolean);
}

function setSessionCookie(req, res, actor) {
  const token = createSessionToken(actor);
  const [name, ...options] = cookieOptions(req);
  res.setHeader("Set-Cookie", `${name}=${encodeURIComponent(token)}; ${options.join("; ")}`);
}

function clearSessionCookie(req, res) {
  const secure = req.secure || req.get("x-forwarded-proto") === "https";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`
  );
}

function attachActor(req, _res, next) {
  req.actor = actorFromCookieHeader(req.headers.cookie);
  next();
}

const PASSWORD_CHANGE_REQUIRED = { error: "Смените временный пароль", code: "PASSWORD_CHANGE_REQUIRED" };

function requireAuth(req, res, next) {
  if (!req.actor) return res.status(401).json({ error: "Authentication required" });
  if (req.actor.mustChangePassword) return res.status(403).json(PASSWORD_CHANGE_REQUIRED);
  next();
}

function requireAdmin(req, res, next) {
  if (!req.actor) return res.status(401).json({ error: "Authentication required" });
  if (req.actor.mustChangePassword) return res.status(403).json(PASSWORD_CHANGE_REQUIRED);
  if (req.actor.role !== "admin") return res.status(403).json({ error: "Administrator access required" });
  next();
}

function accountBelongsToActor(state, actor, accountId) {
  if (actor.role === "admin") return true;
  const account = state.accounts.find((item) => item.id === accountId);
  if (!account) return false;
  const linkedAccountId = actorRosterAccountId(actor);
  if (linkedAccountId) return account.id === linkedAccountId;
  return normalizeUsername(account.nickname) === normalizeUsername(actor.username);
}

function playerBelongsToActor(state, actor, playerId) {
  if (actor.role === "admin") return true;
  const player = state.players.find((item) => item.id === playerId);
  return Boolean(player && accountBelongsToActor(state, actor, player.accountId));
}

// Ограничения на то, что пользователь может записать в общий layout: без них один запрос
// (до 5 МБ) раздувает базу, все 30 снимков истории и рассылку каждому клиенту.
const USER_TEXT_LIMITS = {
  name: 64,
  realm: 64,
  surname: 64,
  class: 32,
  notes: 2000,
  specialization: 64,
  lootProfile: 32,
  tierToken: 8,
  nickname: 64,
  server: 64
};
const USER_MAX_OBTAINED_ITEMS = 1000;
const SAFE_IDENTIFIER = /^[\p{L}\p{N}_.:-]{1,120}$/u;

function userTextViolation(values) {
  for (const [key, limit] of Object.entries(USER_TEXT_LIMITS)) {
    if (!Object.prototype.hasOwnProperty.call(values, key)) continue;
    const value = values[key];
    if (value == null) continue;
    if (typeof value !== "string") return `Field ${key} must be text`;
    if (value.length > limit) return `Field ${key} is longer than ${limit} characters`;
  }
  return null;
}

function seasonViolation(seasonId, options) {
  if (seasonId === undefined) return null;
  if (typeof seasonId !== "string" || !SAFE_IDENTIFIER.test(seasonId)) return "Invalid season id";
  if (options.knownSeasonIds && !options.knownSeasonIds.has(seasonId)) return "Unknown season";
  return null;
}

function authorizeOperation(state, actor, operation, options = {}) {
  if (!actor) return { ok: false, error: "Authentication required" };
  if (actor.role === "admin") return { ok: true, operation };

  switch (operation.type) {
    case "MOVE_PLAYER":
    case "REMOVE_PLAYER":
      return playerBelongsToActor(state, actor, operation.playerId)
        ? { ok: true, operation }
        : { ok: false, error: "You can move only your characters" };
    case "SWAP_PLAYERS":
      return playerBelongsToActor(state, actor, operation.playerAId)
        && playerBelongsToActor(state, actor, operation.playerBId)
        ? { ok: true, operation }
        : { ok: false, error: "You can swap only your characters" };
    case "REORDER":
      // Require an identity: index-only commands could reorder someone else's character.
      return typeof operation.playerId === "string"
        && Boolean(operation.playerId)
        && operation.containerId !== "bench" && operation.containerId !== "roster"
        && playerBelongsToActor(state, actor, operation.playerId)
        ? { ok: true, operation }
        : { ok: false, error: "You can reorder only your characters in raids" };
    case "ADD_PLAYER": {
      const textViolation = userTextViolation(operation.player || {}) || userTextViolation(operation.account || {});
      if (textViolation) return { ok: false, error: textViolation };
      const accountId = operation.account?.id || operation.player?.accountId;
      if (accountId && rosterAccountClaimedByAnother(actor, accountId)) {
        return { ok: false, error: "This roster account belongs to another user" };
      }
      if (accountId && state.accounts.some((account) => account.id === accountId)) {
        const linkedAccountId = actorRosterAccountId(actor);
        return accountBelongsToActor(state, actor, accountId)
          ? {
              ok: true,
              operation: sanitizeUserAddPlayer(operation),
              ...(!linkedAccountId ? { bindRosterAccountId: accountId } : {})
            }
          : { ok: false, error: "You can edit only your account" };
      }
      const linkedAccountId = actorRosterAccountId(actor);
      const linkedAccountStillExists = linkedAccountId && state.accounts.some((account) => account.id === linkedAccountId);
      if (linkedAccountStillExists) {
        return { ok: false, error: "Your login is already linked to another roster account" };
      }
      return accountId && normalizeUsername(operation.account?.nickname) === normalizeUsername(actor.username)
        ? { ok: true, operation: sanitizeUserAddPlayer(operation), bindRosterAccountId: accountId }
        : { ok: false, error: "New account nickname must match the signed-in user" };
    }
    case "UPDATE_PLAYER": {
      if (!playerBelongsToActor(state, actor, operation.playerId)) {
        return { ok: false, error: "You can edit only your characters" };
      }
      const allowed = new Set([
        // Сейвы (lockoutStatus/raidLockouts) приходят только из Armory на сервере.
        "name", "realm", "surname", "class", "lootPriority", "tierToken", "notes", "isGeared",
        "lootProfile", "specialization", "lootProfileLocked"
      ]);
      const updates = Object.fromEntries(
        Object.entries(operation.updates || {}).filter(([key]) => allowed.has(key))
      );
      if (Object.keys(updates).length === 0) {
        return { ok: false, error: "No user-editable character fields were provided" };
      }
      const textViolation = userTextViolation(updates);
      if (textViolation) return { ok: false, error: textViolation };
      return { ok: true, operation: { ...operation, updates } };
    }
    case "SET_PLAYER_LOOT_OBTAINED":
    case "SET_PLAYER_SEASON_GEARED": {
      if (!playerBelongsToActor(state, actor, operation.playerId)) {
        return { ok: false, error: "You can edit only your characters" };
      }
      const seasonError = seasonViolation(operation.seasonId, options);
      if (seasonError) return { ok: false, error: seasonError };
      if (operation.type === "SET_PLAYER_LOOT_OBTAINED") {
        if (typeof operation.itemId !== "string" || !SAFE_IDENTIFIER.test(operation.itemId)) {
          return { ok: false, error: "Invalid item id" };
        }
        if (operation.obtained) {
          const player = state.players.find((item) => item.id === operation.playerId);
          const seasonId = operation.seasonId ?? "midnight-s1";
          const obtained = player?.seasonProgress?.[seasonId]?.obtainedLootDifficulties ?? {};
          if (!Object.prototype.hasOwnProperty.call(obtained, operation.itemId) &&
              Object.keys(obtained).length >= USER_MAX_OBTAINED_ITEMS) {
            return { ok: false, error: "Too many obtained items for this season" };
          }
        }
      }
      return { ok: true, operation };
    }
    case "DELETE_PLAYER": {
      if (!playerBelongsToActor(state, actor, operation.playerId)) {
        return { ok: false, error: "You can edit only your characters" };
      }
      // Админ может удалить персонажа целиком; игрок не должен менять состав зафиксированной доски.
      const onLockedBoard = state.raids.some((raid) => isBoardLocked(state, raid.tier) &&
        [raid.tanks, raid.damagers, raid.healers].some((slots) => Array.isArray(slots) && slots.includes(operation.playerId)));
      if (onLockedBoard) return { ok: false, error: "Character is in a raid on a locked board" };
      return { ok: true, operation };
    }
    case "UPDATE_ACCOUNT": {
      if (!accountBelongsToActor(state, actor, operation.accountId)) {
        return { ok: false, error: "You can edit only your account" };
      }
      const updates = typeof operation.updates?.server === "string" ? { server: operation.updates.server } : {};
      const textViolation = userTextViolation(updates);
      if (textViolation) return { ok: false, error: textViolation };
      return { ok: true, operation: { ...operation, updates } };
    }
    case "REORDER_ACCOUNT_PLAYERS":
      return accountBelongsToActor(state, actor, operation.accountId)
        ? { ok: true, operation }
        : { ok: false, error: "You can edit only your account" };
    default:
      return { ok: false, error: "This operation requires administrator access" };
  }
}

function sanitizeUserAddPlayer(operation) {
  const player = operation.player || {};
  const account = operation.account;
  return {
    ...operation,
    // Новый аккаунт создаётся из op.account целиком, поэтому пропускаем только известные поля.
    ...(account && typeof account === "object" ? {
      account: { id: account.id, nickname: account.nickname, server: account.server }
    } : {}),
    player: {
      id: player.id,
      accountId: player.accountId,
      game: player.game === "forever" ? "forever" : undefined,
      name: player.name,
      realm: player.realm,
      surname: player.surname,
      class: player.class,
      lootPriority: player.lootPriority,
      tierToken: player.tierToken,
      notes: player.notes,
      isGeared: player.isGeared,
      lootProfile: player.lootProfile,
      specialization: player.specialization,
      lootProfileLocked: player.lootProfileLocked,
      obtainedLootItemIds: Array.isArray(player.obtainedLootItemIds)
        ? player.obtainedLootItemIds
          .filter((id) => typeof id === "string" && SAFE_IDENTIFIER.test(id))
          .slice(0, USER_MAX_OBTAINED_ITEMS)
        : undefined
    }
  };
}

function authenticateSocket(socket, next) {
  const actor = actorFromCookieHeader(socket.handshake.headers.cookie);
  if (!actor) return next(new Error("Authentication required"));
  if (actor.mustChangePassword) return next(new Error("Password change required"));
  socket.data.actor = actor;
  next();
}

module.exports = {
  COOKIE_NAME,
  actorFromCookieHeader,
  attachActor,
  authenticate,
  authenticateSocket,
  authorizeOperation,
  changeOwnPassword,
  clearSessionCookie,
  createPasswordRecord,
  createSessionToken,
  hashPassword,
  migrateUserRosterLinks,
  normalizeUsername,
  playerBelongsToActor,
  readUsers,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  setUserRosterAccount,
  validNewPassword,
  verifySessionToken,
  writeUsers
};
