const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const {
  applyBoardOperation,
  ensureState,
  getOperationVersionConflict,
  validateLayout
} = require("./boardOps");
const { createLayoutRepository } = require("./layoutRepository");
const { normalizeSeasonLootCatalog } = require("../.server-dist/shared/lootCatalog.js");
const { boardOptimizationSignature } = require("../.server-dist/shared/optimizationSignature.js");
const { MIDNIGHT_SEASON_LOOT_CATALOG } = require("../.server-dist/shared/midnightLootCatalog.js");
const {
  MIDNIGHT_SEASON_2_LOOT_CATALOG
} = require("../.server-dist/shared/midnightSeason2PtrLootCatalog.js");
const { BlizzardService } = require("./blizzardService");
const {
  DEFAULT_ARMORY_REFRESH_INTERVAL_MS,
  DEFAULT_ARMORY_REQUEST_DELAY_MS,
  applyArmoryResults,
  createArmoryScheduler
} = require("./armoryScheduler");
const { createManualArmoryRefreshService } = require("./armoryManualRefresh");
const { repairMissingPlayerRealms } = require("./rosterRepair");
const {
  buildDiscordRaidPayload,
  executeDiscordWebhook,
  readDiscordWebhookUrl
} = require("./discordWebhook");
const {
  actorFromCookieHeader,
  attachActor,
  authenticate,
  authenticateSocket,
  authorizeOperation,
  changeOwnPassword,
  clearSessionCookie,
  createPasswordRecord,
  migrateUserRosterLinks,
  normalizeUsername,
  playerBelongsToActor,
  readUsers,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  setUserRosterAccount,
  validNewPassword,
  writeUsers
} = require("./auth");

// raw-body/body-parser иногда бросает "request aborted" до передачи в Express — процесс падает. Не выходим.
process.on("uncaughtException", (err) => {
  const msg = (err && err.message) ? String(err.message) : "";
  if (msg.toLowerCase().includes("request aborted") || (err.type === "entity.parse.failed")) {
    console.error("Suppressed uncaught (body/abort):", msg);
    return;
  }
  throw err;
});

const app = express();
const server = http.createServer(app);
const io = new Server(server);
// Доверять X-Forwarded-* только за реальным reverse proxy (TRUST_PROXY=1 для одного Nginx/Caddy).
// Без прокси клиент может подделать X-Forwarded-For и обойти ограничение попыток входа.
const TRUST_PROXY = process.env.TRUST_PROXY;
app.set("trust proxy", TRUST_PROXY ? (/^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY) : false);
app.disable("x-powered-by");
// Базовые защитные заголовки. Полноценный CSP (с Wowhead-тултипами и иконками Blizzard)
// стоит включать вместе с HTTPS на новом сервере; frame-ancestors уже запрещает кликджекинг.
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(attachActor);
const PORT = process.env.API_PORT || 3001;
const HOST = process.env.API_HOST;
const DATA_DIR = process.env.WOW_DATA_DIR
  ? path.resolve(process.env.WOW_DATA_DIR)
  : path.join(__dirname, "data");
const DISCORD_WEBHOOK_FILE = process.env.WOW_DISCORD_WEBHOOK_FILE
  ? path.resolve(process.env.WOW_DISCORD_WEBHOOK_FILE)
  : path.join(DATA_DIR, "discord-webhook-url");
const repository = createLayoutRepository({ dataDir: DATA_DIR });
repository.ensureLootCatalog(MIDNIGHT_SEASON_2_LOOT_CATALOG, "bundled", {
  replaceCatalogIds: [MIDNIGHT_SEASON_LOOT_CATALOG.id, MIDNIGHT_SEASON_2_LOOT_CATALOG.id],
  replaceCreatedBy: ["bundled", "bundled-ptr"]
});
repository.registerLootCatalog(MIDNIGHT_SEASON_LOOT_CATALOG, "bundled-legacy");
const blizzardService = new BlizzardService({
  itemIconCacheFile: path.join(DATA_DIR, "blizzard-item-media-cache.json")
});

if (readUsers().length === 0) {
  console.error("No users configured. Set WOW_USER_PASSWORD and run: npm run user:set -- --username admin --role admin");
  process.exit(1);
}

const initialLayout = repository.readLayout();
const repairedPlayerRealms = repairMissingPlayerRealms(initialLayout);
if (repairedPlayerRealms > 0) {
  repository.writeLayout(initialLayout);
  console.log(`Restored realm for ${repairedPlayerRealms} character(s) from their roster account`);
}

const migratedRosterLinks = migrateUserRosterLinks(initialLayout);
if (migratedRosterLinks > 0) {
  console.log(`Linked ${migratedRosterLinks} existing user(s) to roster accounts`);
}

app.post("/api/blizzard/equipment-from-server", express.json(), requireAdmin, async (req, res) => {
  try {
    const config = repository.getSetting("blizzard");
    if (!config?.clientId || !config?.clientSecret) {
      return res.status(503).json({ error: "API keys not configured on server. Ask admin to set API settings." });
    }
    const { realm, characterName, game, surname } = req.body || {};
    const result = game === "forever"
      ? await blizzardService.getForeverCharacter(config, characterName, surname)
      : await blizzardService.getCharacterEquipment(config, realm, characterName);
    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error || "Blizzard request failed" });
    }
    res.json(result.data);
  } catch (error) {
    console.error("POST /api/blizzard/equipment-from-server", error);
    res.status(500).json({ error: error.message || "Blizzard proxy error" });
  }
});

// WoW: Forever guild roster preview for the import dialog (nothing is written).
app.get("/api/forever/guilds/:guild/roster", requireAdmin, async (req, res) => {
  try {
    const config = repository.getSetting("blizzard");
    if (!config?.clientId || !config?.clientSecret) {
      return res.status(503).json({ error: "API ключи Blizzard не настроены" });
    }
    const result = await blizzardService.getForeverGuildRoster(config, String(req.params.guild || ""));
    if (result.status === 404) return res.status(404).json({ error: "Гильдия не найдена в WoW: Forever" });
    if (result.status !== 200) return res.status(result.status).json({ error: result.error || "Blizzard request failed" });
    res.json(result.data);
  } catch (error) {
    console.error("GET /api/forever/guilds/:guild/roster", error);
    res.status(500).json({ error: error.message || "Blizzard proxy error" });
  }
});

let writeLock = null;
async function runWithWriteLock(fn) {
  while (writeLock) await writeLock;
  const work = Promise.resolve().then(fn);
  writeLock = work;
  try {
    return await work;
  } finally {
    if (writeLock === work) writeLock = null;
  }
}

function withLock(fn) {
  return (req, res, next) => {
    void runWithWriteLock(() => fn(req, res)).catch(next);
  };
}

function positiveEnvironmentNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const armoryScheduler = createArmoryScheduler({
  getConfig: () => repository.getSetting("blizzard"),
  getLayout: () => repository.readLayout(),
  blizzardService,
  applyResults: (results) => applyArmoryResults({
    repository,
    runWithWriteLock,
    emitOperation: (operation) => io.emit("operation", operation),
    results
  }),
  intervalMs: positiveEnvironmentNumber("ARMORY_REFRESH_INTERVAL_MS", DEFAULT_ARMORY_REFRESH_INTERVAL_MS),
  requestDelayMs: positiveEnvironmentNumber("ARMORY_REQUEST_DELAY_MS", DEFAULT_ARMORY_REQUEST_DELAY_MS)
});

const manualArmoryRefresh = createManualArmoryRefreshService({
  getConfig: () => repository.getSetting("blizzard"),
  getLayout: () => repository.readLayout(),
  getCooldowns: () => repository.getSetting("armory-manual-refresh"),
  setCooldowns: (cooldowns) => repository.setSetting("armory-manual-refresh", cooldowns),
  blizzardService,
  applyResults: (results) => applyArmoryResults({
    repository,
    runWithWriteLock,
    emitOperation: (operation) => io.emit("operation", operation),
    results
  }),
  canRefreshPlayer: playerBelongsToActor,
  onCooldown: (payload) => io.emit("armory-manual-refresh", payload)
});

app.use(express.json({ limit: "5mb" }));

app.get("/api/armory/manual-refresh-status", requireAuth, (req, res) => {
  res.json(manualArmoryRefresh.getStatus(req.actor));
});

app.post("/api/armory/players/:playerId/refresh", requireAuth, async (req, res, next) => {
  try {
    const result = await manualArmoryRefresh.refresh(req.actor, String(req.params.playerId || ""));
    if (result.status === 429 && result.retryAfterMs) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
    }
    res.status(result.status).json(result);
  } catch (error) {
    next(error);
  }
});

const failedLoginAttempts = new Map();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of failedLoginAttempts) {
    if (entry.blockedUntil <= now && entry.windowStarted <= now - LOGIN_WINDOW_MS) failedLoginAttempts.delete(key);
  }
}, LOGIN_WINDOW_MS).unref();

app.post("/api/auth/login", (req, res) => {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const previous = failedLoginAttempts.get(key);
  if (previous && previous.blockedUntil > now) {
    return res.status(429).json({ error: "Too many login attempts. Try again later." });
  }
  const body = req.body || {};
  const actor = authenticate(body.role, body.username, body.password);
  if (!actor) {
    registerFailedAttempt(key, now);
    return res.status(401).json({ error: "Invalid credentials" });
  }
  failedLoginAttempts.delete(key);
  setSessionCookie(req, res, actor);
  res.json(sessionPayload(actor));
});

function sessionPayload(actor) {
  return {
    role: actor.role,
    username: actor.role === "user" ? actor.username : null,
    rosterAccountId: actor.role === "user" ? (actor.rosterAccountId ?? null) : null,
    mustChangePassword: actor.mustChangePassword === true
  };
}

function registerFailedAttempt(key, now) {
  const previous = failedLoginAttempts.get(key);
  const count = previous && previous.windowStarted > now - LOGIN_WINDOW_MS ? previous.count + 1 : 1;
  failedLoginAttempts.set(key, {
    count,
    windowStarted: count === 1 ? now : previous.windowStarted,
    blockedUntil: count >= 10 ? now + 5 * 60 * 1000 : 0
  });
}

app.get("/api/auth/session", (req, res) => {
  if (!req.actor) return res.status(401).json({ error: "No active session" });
  res.json(sessionPayload(req.actor));
});

// Смена собственного пароля (обязательна после временного пароля от администратора).
app.post("/api/auth/change-password", withLock(async (req, res) => {
  if (!req.actor) return res.status(401).json({ error: "Authentication required" });
  const key = `password:${req.ip || req.socket.remoteAddress || "unknown"}`;
  const now = Date.now();
  const previous = failedLoginAttempts.get(key);
  if (previous && previous.blockedUntil > now) {
    return res.status(429).json({ error: "Слишком много попыток. Попробуйте позже." });
  }
  const result = changeOwnPassword(req.actor, req.body?.currentPassword, req.body?.newPassword);
  if (!result.ok) {
    if (result.status === 403) registerFailedAttempt(key, now);
    return res.status(result.status).json({ error: result.error });
  }
  failedLoginAttempts.delete(key);
  // Старые сессии (другие вкладки и устройства) недействительны: выдаём новую cookie.
  if (result.user.role === "user") disconnectManagedUser(result.user.username);
  setSessionCookie(req, res, result.user);
  if (result.user.role === "user") broadcastUsersChanged();
  res.json(sessionPayload(result.user));
}));

app.post("/api/auth/logout", (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

function publicUsers() {
  return readUsers()
    .map((user) => ({
      username: user.username,
      role: user.role,
      rosterAccountId: user.role === "user" && typeof user.rosterAccountId === "string"
        ? user.rosterAccountId
        : null,
      mustChangePassword: user.mustChangePassword === true
    }))
    .sort((left, right) => left.username.localeCompare(right.username, "ru"));
}

function validManagedUsername(value) {
  return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,39}$/u.test(value);
}

const validManagedPassword = validNewPassword;

function disconnectManagedUser(username) {
  const normalized = normalizeUsername(username);
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.actor?.role === "user" && normalizeUsername(socket.data.actor.username) === normalized) {
      socket.disconnect(true);
    }
  }
}

const ADMIN_ROOM = "admins";

function broadcastUsersChanged() {
  // Список логинов и их привязок нужен только администраторам.
  io.to(ADMIN_ROOM).emit("users-changed", { users: publicUsers() });
}

app.get("/api/admin/users", requireAdmin, (_req, res) => {
  res.json({ users: publicUsers() });
});

app.post("/api/admin/users", requireAdmin, withLock(async (req, res) => {
  const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
  const password = req.body?.password;
  const rosterAccountId = typeof req.body?.rosterAccountId === "string" && req.body.rosterAccountId.trim()
    ? req.body.rosterAccountId.trim()
    : null;
  const normalized = normalizeUsername(username);
  if (!validManagedUsername(username) || normalized === "admin") {
    return res.status(400).json({ error: "Логин: 2–40 букв, цифр, пробелов, точек, дефисов или подчёркиваний" });
  }
  if (!validManagedPassword(password)) {
    return res.status(400).json({ error: "Пароль должен содержать 12–128 символов" });
  }
  const users = readUsers();
  if (users.some((user) => normalizeUsername(user.username) === normalized)) {
    return res.status(409).json({ error: "Пользователь с таким логином уже существует" });
  }
  if (rosterAccountId) {
    const layout = repository.readLayout();
    if (!layout?.accounts?.some((account) => account.id === rosterAccountId)) {
      return res.status(400).json({ error: "Выбранная запись ростера не существует" });
    }
    if (users.some((user) => user.role === "user" && user.rosterAccountId === rosterAccountId)) {
      return res.status(409).json({ error: "Эта запись ростера уже привязана к другому пользователю" });
    }
  }
  users.push({
    username,
    role: "user",
    rosterAccountId,
    sessionVersion: 0,
    // Пароль от администратора всегда временный: игрок задаёт свой при первом входе.
    mustChangePassword: true,
    password: createPasswordRecord(password)
  });
  writeUsers(users);
  broadcastUsersChanged();
  res.status(201).json({ user: { username, role: "user", rosterAccountId, mustChangePassword: true } });
}));

app.put("/api/admin/users/:username/roster-account", requireAdmin, withLock(async (req, res) => {
  const normalized = normalizeUsername(req.params.username);
  if (!normalized || normalized === "admin") {
    return res.status(400).json({ error: "Системного администратора нельзя привязать к ростеру" });
  }
  const rosterAccountId = typeof req.body?.rosterAccountId === "string" && req.body.rosterAccountId.trim()
    ? req.body.rosterAccountId.trim()
    : null;
  if (rosterAccountId) {
    const layout = repository.readLayout();
    if (!layout?.accounts?.some((account) => account.id === rosterAccountId)) {
      return res.status(400).json({ error: "Выбранная запись ростера не существует" });
    }
  }
  const result = setUserRosterAccount(req.params.username, rosterAccountId, { invalidateSessions: true });
  if (!result.ok) {
    const status = result.error.includes("другому") ? 409 : 404;
    return res.status(status).json({ error: result.error });
  }
  disconnectManagedUser(result.user.username);
  broadcastUsersChanged();
  res.json({
    user: {
      username: result.user.username,
      role: "user",
      rosterAccountId: result.user.rosterAccountId ?? null
    }
  });
}));

app.put("/api/admin/users/:username/password", requireAdmin, withLock(async (req, res) => {
  const normalized = normalizeUsername(req.params.username);
  const password = req.body?.password;
  if (!normalized || normalized === "admin") return res.status(400).json({ error: "Системного администратора нельзя изменить здесь" });
  if (!validManagedPassword(password)) return res.status(400).json({ error: "Пароль должен содержать 12–128 символов" });
  const users = readUsers();
  const index = users.findIndex((user) => user.role === "user" && normalizeUsername(user.username) === normalized);
  if (index < 0) return res.status(404).json({ error: "Пользователь не найден" });
  users[index] = {
    ...users[index],
    sessionVersion: Number(users[index].sessionVersion || 0) + 1,
    mustChangePassword: true,
    password: createPasswordRecord(password)
  };
  writeUsers(users);
  disconnectManagedUser(users[index].username);
  broadcastUsersChanged();
  res.json({
    user: {
      username: users[index].username,
      role: "user",
      rosterAccountId: users[index].rosterAccountId ?? null,
      mustChangePassword: true
    }
  });
}));

app.delete("/api/admin/users/:username", requireAdmin, withLock(async (req, res) => {
  const normalized = normalizeUsername(req.params.username);
  if (!normalized || normalized === "admin") return res.status(400).json({ error: "Системного администратора нельзя удалить" });
  const users = readUsers();
  const user = users.find((candidate) => candidate.role === "user" && normalizeUsername(candidate.username) === normalized);
  if (!user) return res.status(404).json({ error: "Пользователь не найден" });
  writeUsers(users.filter((candidate) => candidate !== user));
  disconnectManagedUser(user.username);
  broadcastUsersChanged();
  res.json({ ok: true });
}));

// Отклонять запросы с невалидным/вредоносным путём (URIError при decode) до static — иначе процесс падает
app.use((req, res, next) => {
  try {
    const p = req.path || "";
    if (p.includes("%")) {
      p.split("/").forEach((seg) => {
        if (seg) decodeURIComponent(seg);
      });
    }
  } catch (e) {
    if (e instanceof URIError) {
      return res.status(400).json({ error: "Bad request" });
    }
    return next(e);
  }
  next();
});

async function readLayoutAsync() {
  return repository.readLayout();
}

async function writeLayoutAsync(data, options = {}) {
  return repository.writeLayout(data, options);
}

function replacementVersions(currentInput, replacementInput) {
  const current = ensureState(currentInput);
  const replacement = ensureState(replacementInput);
  return {
    boardVersions: Object.fromEntries(
      replacement.boards.map((board) => [board.id, (current.boardVersions[board.id] ?? 1) + 1])
    ),
    rosterVersion: current.rosterVersion + 1
  };
}

app.get("/api/layout", requireAuth, async (req, res) => {
  try {
    const data = await readLayoutAsync();
    if (!data) return res.status(404).json({ error: "No layout saved yet" });
    const version = typeof data.version === "number" ? data.version : 1;
    res.json({ ...data, version });
  } catch (err) {
    console.error("GET /api/layout", err);
    res.status(500).json({ error: "Failed to read layout" });
  }
});

app.post("/api/layout", requireAdmin, withLock(async (req, res) => {
  try {
    const data = req.body;
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.players) || !Array.isArray(data.raids) || !Array.isArray(data.bench)) {
      return res.status(400).json({ error: "Invalid layout payload" });
    }
    const normalized = ensureState(data);
    const issues = validateLayout(normalized);
    if (issues.length > 0) return res.status(422).json({ error: "Layout invariants failed", issues });
    const current = await readLayoutAsync();
    const currentVersion = current && typeof current.version === "number" ? current.version : 1;
    const clientVersion = typeof data.version === "number" ? data.version : null;
    if (current && clientVersion === null) {
      return res.status(428).json({ error: "Layout version is required" });
    }
    if (current && clientVersion !== currentVersion) {
      return res.status(409).json({ ...current, version: currentVersion });
    }
    const nextVersion = current ? currentVersion + 1 : 1;
    const scopedVersions = current ? replacementVersions(current, normalized) : {
      boardVersions: normalized.boardVersions,
      rosterVersion: normalized.rosterVersion
    };
    const toSave = { ...normalized, ...scopedVersions, version: nextVersion };
    await writeLayoutAsync(toSave);
    res.json({ ok: true, version: nextVersion, ...scopedVersions });
  } catch (err) {
    console.error("POST /api/layout", err);
    res.status(500).json({ error: "Failed to save layout" });
  }
}));

// Rollback server layout to state from N minutes ago (1, 5, or 15).
app.post("/api/layout/rollback", requireAdmin, withLock(async (req, res) => {
  try {
    const minutes = req.body && [1, 5, 15].includes(Number(req.body.minutes)) ? Number(req.body.minutes) : null;
    if (minutes == null) {
      return res.status(400).json({ error: "Invalid minutes: use 1, 5, or 15" });
    }
    const layout = repository.findRollbackSnapshot(minutes);
    if (!layout) return res.status(404).json({ error: `Нет снимка старше ${minutes} мин: история пуста или правок ещё не было` });
    const current = await readLayoutAsync();
    const nextVersion = (current?.version ?? 1) + 1;
    const normalized = ensureState(layout);
    const scopedVersions = current ? replacementVersions(current, normalized) : {
      boardVersions: normalized.boardVersions,
      rosterVersion: normalized.rosterVersion
    };
    const toSave = { ...normalized, ...scopedVersions, version: nextVersion };
    await writeLayoutAsync(toSave, { skipHistory: true });
    io.emit("layout-replaced", { version: nextVersion, reason: "rollback" });
    res.json(toSave);
  } catch (error) {
    console.error("POST /api/layout/rollback", error);
    if (!res.headersSent) res.status(500).json({ error: "Failed to rollback" });
  }
}));

app.get("/api/settings", requireAdmin, (req, res) => {
  try {
    const data = repository.getSetting("blizzard");
    if (!data || typeof data.clientId !== "string" || typeof data.clientSecret !== "string") {
      return res.status(404).json({ error: "No settings saved" });
    }
    res.json({
      clientId: data.clientId,
      clientSecret: "",
      configured: Boolean(data.clientId && data.clientSecret),
      region: (data.region && data.region.trim()) || "eu",
    });
  } catch (err) {
    console.error("GET /api/settings", err);
    res.status(500).json({ error: "Failed to read settings" });
  }
});

app.post("/api/settings", requireAdmin, express.json(), (req, res) => {
  try {
    const data = req.body || {};
    if (typeof data.clientId !== "string" || typeof data.clientSecret !== "string") {
      return res.status(400).json({ error: "Missing clientId or clientSecret" });
    }
    const existing = repository.getSetting("blizzard") || {};
    const clientSecret = String(data.clientSecret).trim() || String(existing.clientSecret || "").trim();
    if (!String(data.clientId).trim() || !clientSecret) {
      return res.status(400).json({ error: "Client ID and Client Secret are required" });
    }
    repository.setSetting("blizzard", {
      clientId: String(data.clientId).trim(),
      clientSecret,
      region: (data.region && String(data.region).trim()) || "eu"
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("POST /api/settings", err);
    res.status(500).json({ error: "Failed to save settings" });
  }
});

app.get("/api/loot-catalog/active", requireAuth, (_req, res) => {
  try {
    const catalog = repository.getActiveLootCatalog();
    if (!catalog) return res.status(404).json({ error: "No active loot catalog" });
    res.json(catalog);
  } catch (error) {
    console.error("GET /api/loot-catalog/active", error);
    res.status(500).json({ error: "Failed to read loot catalog" });
  }
});

app.get("/api/loot-catalog/versions", requireAuth, (_req, res) => {
  try {
    res.json({ versions: repository.listLootCatalogVersions() });
  } catch (error) {
    console.error("GET /api/loot-catalog/versions", error);
    res.status(500).json({ error: "Failed to read loot catalog versions" });
  }
});

app.get("/api/loot-catalog/:catalogId/:version", requireAuth, (req, res) => {
  try {
    const catalog = repository.getLootCatalog(
      String(req.params.catalogId || "").slice(0, 120),
      String(req.params.version || "").slice(0, 80)
    );
    if (!catalog) return res.status(404).json({ error: "Loot catalog not found" });
    res.json(catalog);
  } catch (error) {
    console.error("GET /api/loot-catalog/:catalogId/:version", error);
    res.status(500).json({ error: "Failed to read loot catalog" });
  }
});

app.get("/api/admin/loot-catalog/versions", requireAdmin, (_req, res) => {
  try {
    res.json({ versions: repository.listLootCatalogVersions() });
  } catch (error) {
    console.error("GET /api/admin/loot-catalog/versions", error);
    res.status(500).json({ error: "Failed to read loot catalog versions" });
  }
});

app.put("/api/admin/loot-catalog/active", requireAdmin, withLock(async (req, res) => {
  const catalog = normalizeSeasonLootCatalog(req.body);
  if (!catalog) return res.status(400).json({ error: "Invalid loot catalog" });
  try {
    repository.saveLootCatalog(catalog, req.actor.username || "admin");
    io.emit("loot-catalog-changed", { id: catalog.id, version: catalog.version });
    res.json(catalog);
  } catch (error) {
    if (error instanceof Error && error.message.includes("already exists")) {
      return res.status(409).json({ error: error.message });
    }
    throw error;
  }
}));

// Schedule: 7 days × N slots. Legacy string cells are migrated to structured entries.
const SCHEDULE_ROWS = 7;
const SCHEDULE_MAX_SLOTS = 16;

function defaultSchedule() {
  const cells = Array.from({ length: SCHEDULE_ROWS }, () => []);
  return { cells };
}

function normalizeSchedule(data) {
  const raw = (data && data.cells) && Array.isArray(data.cells) ? data.cells : [];
  const cells = Array.from({ length: SCHEDULE_ROWS }, (_, i) => {
    const row = Array.isArray(raw[i]) ? raw[i] : [];
    const normalized = row.slice(0, SCHEDULE_MAX_SLOTS).map((value) => {
      if (typeof value === "string") return { time: value, raidId: "", note: "" };
      if (!value || typeof value !== "object") return { time: "", raidId: "", note: "" };
      return {
        time: typeof value.time === "string" ? value.time.slice(0, 40) : "",
        raidId: typeof value.raidId === "string" ? value.raidId.slice(0, 120) : "",
        note: typeof value.note === "string" ? value.note.slice(0, 160) : ""
      };
    });
    while (normalized.length > 0) {
      const last = normalized[normalized.length - 1];
      if (last.time.trim() || last.raidId.trim() || last.note.trim()) break;
      normalized.pop();
    }
    return normalized;
  });
  return { cells };
}

app.get("/api/schedule", requireAuth, (req, res) => {
  try {
    const data = repository.getSetting("schedule") || defaultSchedule();
    res.json(normalizeSchedule(data));
  } catch (err) {
    console.error("GET /api/schedule", err);
    res.status(500).json({ error: "Failed to read schedule" });
  }
});

app.post("/api/schedule", requireAdmin, express.json(), (req, res) => {
  try {
    const payload = req.body || {};
    const { cells } = normalizeSchedule(payload);
    repository.setSetting("schedule", { cells });
    res.json({ ok: true });
  } catch (err) {
    console.error("POST /api/schedule", err);
    res.status(500).json({ error: "Failed to save schedule" });
  }
});

const DISCORD_PUBLISH_COOLDOWN_MS = 10_000;
const discordPublishCooldowns = new Map();

app.post("/api/discord/boards/:boardId/raids/:raidId", requireAdmin, async (req, res) => {
  const boardId = String(req.params.boardId || "").trim();
  const raidId = String(req.params.raidId || "").trim();
  if (!boardId || boardId.length > 120 || !raidId || raidId.length > 120) {
    return res.status(400).json({ error: "Valid boardId and raidId are required" });
  }

  const webhookUrl = readDiscordWebhookUrl(DISCORD_WEBHOOK_FILE);
  if (!webhookUrl) return res.status(503).json({ error: "Discord webhook is not configured" });

  const cooldownKey = `${boardId}:${raidId}`;
  const now = Date.now();
  const nextAllowedAt = discordPublishCooldowns.get(cooldownKey) || 0;
  if (nextAllowedAt > now) {
    const retryAfterMs = nextAllowedAt - now;
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
    return res.status(429).json({ error: "Raid was just published", retryAfterMs });
  }

  const layout = await readLayoutAsync();
  const board = layout?.boards?.find((item) => item.id === boardId);
  if (!board) return res.status(404).json({ error: "Board not found" });
  const raid = layout.raids.find((item) => item.id === raidId && item.tier === boardId);
  if (!raid) return res.status(404).json({ error: "Raid not found on this board" });

  discordPublishCooldowns.set(cooldownKey, now + DISCORD_PUBLISH_COOLDOWN_MS);
  try {
    const payload = buildDiscordRaidPayload({
      state: layout,
      board,
      raid,
      seasonId: lootCatalogForBoard(board)?.id || board.lootCatalogId || "midnight-s1",
      actorName: req.actor.username
    });
    await executeDiscordWebhook(webhookUrl, payload);
    res.json({ ok: true, sentAt: Date.now() });
  } catch (error) {
    discordPublishCooldowns.delete(cooldownKey);
    console.error("POST /api/discord/boards/:boardId/raids/:raidId", error);
    res.status(502).json({ error: "Discord did not accept the raid composition" });
  }
});

function optimizationSettingKey(boardId) {
  return `optimization:${boardId}`;
}

function lootCatalogForBoard(board) {
  const catalogId = typeof board?.lootCatalogId === "string" ? board.lootCatalogId.trim() : "";
  return (catalogId ? repository.getLootCatalog(catalogId) : null)
    || repository.getActiveLootCatalog();
}

app.get("/api/optimizations/latest", requireAuth, (req, res) => {
  try {
    const boardId = String(req.query.boardId || "").trim();
    if (!boardId || boardId.length > 120) return res.status(400).json({ error: "Valid boardId is required" });
    const result = repository.getSetting(optimizationSettingKey(boardId));
    if (!result) return res.status(404).json({ error: "No optimization result for this board" });
    res.json(result);
  } catch (error) {
    console.error("GET /api/optimizations/latest", error);
    res.status(500).json({ error: "Failed to read optimization result" });
  }
});

app.post("/api/optimizations/latest", requireAdmin, withLock(async (req, res) => {
  const payload = req.body || {};
  const boardId = typeof payload.boardId === "string" ? payload.boardId.trim() : "";
  const report = payload.report;
  const scoreVector = Array.isArray(payload.scoreVector) ? payload.scoreVector.map(Number) : [];
  const deviation = Number(payload.deviation);
  if (!boardId || boardId.length > 120 ||
      !report || typeof report !== "object" || typeof report.signature !== "string" || !Array.isArray(report.raidSummaries) ||
      scoreVector.length === 0 || scoreVector.length > 64 || scoreVector.some((value) => !Number.isFinite(value)) ||
      !Number.isFinite(deviation)) {
    return res.status(400).json({ error: "Invalid optimization result" });
  }

  const layout = await readLayoutAsync();
  const board = layout?.boards?.find((item) => item.id === boardId);
  if (!board) return res.status(404).json({ error: "Board not found" });
  if (board.kind === "party") return res.status(400).json({ error: "Five-player boards do not use raid optimization" });
  const boardRaids = layout.raids.filter((raid) => raid.tier === boardId);
  if (report.signature !== boardOptimizationSignature(board, boardRaids, layout.players, lootCatalogForBoard(board))) {
    return res.status(409).json({ error: "Board changed before optimization result was saved" });
  }

  const result = {
    schemaVersion: 1,
    boardId,
    boardName: board.name,
    appliedAt: Date.now(),
    appliedBy: req.actor.username || "admin",
    layoutVersion: layout.version,
    boardRaids,
    report,
    scoreVector,
    deviation
  };
  repository.setSetting(optimizationSettingKey(boardId), result);
  io.emit("optimization-result", result);
  res.json(result);
}));

async function executeCommand(actor, rawOperation) {
  return runWithWriteLock(async () => {
    if (!rawOperation || typeof rawOperation !== "object") {
      return { ok: false, status: 400, error: "Invalid operation" };
    }
    const commandId = typeof rawOperation.commandId === "string" ? rawOperation.commandId.trim() : "";
    if (!commandId || commandId.length > 160) {
      return { ok: false, status: 400, error: "A valid commandId is required" };
    }
    // Ключ идемпотентности привязан к пользователю: чужой commandId не вернёт чужой результат
    // и не заблокирует чужую команду.
    const commandKey = `${actor?.role || "anonymous"}:${normalizeUsername(actor?.username)}:${commandId}`;
    const previous = repository.getCommandResult(commandKey);
    if (previous) return previous;

    const stored = await readLayoutAsync();
    if (!stored) return { ok: false, status: 409, error: "No layout on server" };
    const state = ensureState(stored);
    const authorized = authorizeOperation(state, actor, rawOperation, {
      knownSeasonIds: new Set(repository.listLootCatalogIds())
    });
    if (!authorized.ok) return { ok: false, status: 403, error: authorized.error };
    const versionConflict = getOperationVersionConflict(state, authorized.operation);
    if (versionConflict) {
      return {
        ok: false,
        status: 409,
        conflict: true,
        error: "Concurrent change in the same data scope",
        ...versionConflict
      };
    }
    const applied = applyBoardOperation(state, authorized.operation);
    if (!applied.ok) {
      return { ok: false, status: 422, error: applied.error, issues: applied.issues };
    }
    const boardVersions = {};
    const removedBoardIds = [];
    for (const boardId of applied.touchedBoardIds) {
      if (Object.prototype.hasOwnProperty.call(applied.state.boardVersions, boardId)) {
        boardVersions[boardId] = applied.state.boardVersions[boardId];
      } else {
        removedBoardIds.push(boardId);
      }
    }
    const operation = {
      ...authorized.operation,
      ...applied.broadcast,
      commandId,
      clientOpId: rawOperation.clientOpId || commandId,
      layoutVersion: applied.state.version,
      boardVersion: applied.state.version,
      boardVersions,
      removedBoardIds,
      rosterVersion: applied.state.rosterVersion,
      rosterChanged: applied.touchedRoster
    };
    const result = {
      ok: true,
      status: 200,
      layoutVersion: applied.state.version,
      boardVersion: applied.state.version,
      boardVersions,
      removedBoardIds,
      rosterVersion: applied.state.rosterVersion,
      rosterChanged: applied.touchedRoster,
      operation
    };
    await writeLayoutAsync(applied.state, { commandId: commandKey, commandResult: result });
    if (authorized.bindRosterAccountId && actor.role === "user") {
      const binding = setUserRosterAccount(actor.username, authorized.bindRosterAccountId);
      if (!binding.ok) console.error(`Failed to link roster account for ${actor.username}: ${binding.error}`);
    }
    io.emit("operation", operation);
    return result;
  });
}

app.post("/api/operations", requireAuth, async (req, res, next) => {
  try {
    const result = await executeCommand(req.actor, req.body);
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  } catch (error) {
    next(error);
  }
});

// Production: serve built frontend from dist.
// Хэшированные файлы из /assets неизменяемы и кэшируются надолго. index.html всегда
// перепроверяется: иначе после деплоя (rsync --delete удаляет старые ассеты) браузер
// до часа держал бы старый index.html со ссылками на уже удалённые JS/CSS.
const DIST = path.join(__dirname, "..", "dist");
if (fs.existsSync(DIST)) {
  // Хэшированные ассеты неизменяемы; deploy.sh хранит старые 14 дней для открытых вкладок.
  app.use("/assets", express.static(path.join(DIST, "assets"), {
    immutable: true,
    maxAge: "1y"
  }));
  // Missing hashed assets must not fall through to index.html: browsers cannot
  // execute the SPA document as a JavaScript module or Web Worker.
  app.get("/assets/*", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(404).type("text/plain").send("Asset not found");
  });
  // index.html и прочие файлы корня всегда перепроверяются, чтобы после деплоя подхватить новые ассеты.
  app.use(express.static(DIST, { index: false, maxAge: 0, setHeaders: (res) => res.setHeader("Cache-Control", "no-cache") }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(DIST, "index.html"));
  });
}

// Не ронять процесс при обрыве запроса, неверном JSON, URIError или ошибках Blizzard API
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const aborted = err.message && String(err.message).toLowerCase().includes("aborted");
  const parseFailed = err.statusCode === 400 || err.type === "entity.parse.failed";
  const payloadTooLarge = err.statusCode === 413 || err.type === "entity.too.large";
  const uriErr = err instanceof URIError;
  if (payloadTooLarge) {
    return res.status(413).json({ error: "Request payload is too large" });
  }
  if (aborted || parseFailed || uriErr) {
    return res.status(400).json({ error: "Bad request" });
  }
  console.error("Unhandled error", err);
  res.status(500).json({ error: "Internal server error" });
});

io.use(authenticateSocket);

function onlineViewers() {
  const viewers = new Map();
  for (const connectedSocket of io.sockets.sockets.values()) {
    if (connectedSocket.data.presenceActive === false) continue;
    const actor = connectedSocket.data.actor;
    if (!actor || typeof actor.username !== "string" || !actor.username.trim()) continue;
    const viewer = {
      username: actor.username.trim(),
      role: actor.role === "admin" ? "admin" : "user"
    };
    viewers.set(`${viewer.role}:${normalizeUsername(viewer.username)}`, viewer);
  }
  return [...viewers.values()].sort((left, right) => {
    if (left.role !== right.role) return left.role === "user" ? -1 : 1;
    return left.username.localeCompare(right.username, "ru");
  });
}

function broadcastPresence() {
  io.emit("presence-changed", { viewers: onlineViewers() });
}

io.on("connection", (socket) => {
  if (socket.data.actor?.role === "admin") socket.join(ADMIN_ROOM);
  socket.data.presenceActive = true;
  broadcastPresence();

  socket.on("presence-active", (active) => {
    if (typeof active !== "boolean" || socket.data.presenceActive === active) return;
    socket.data.presenceActive = active;
    broadcastPresence();
  });

  socket.on("disconnect", () => {
    broadcastPresence();
  });

  socket.on("operation", async (operation, ack) => {
    try {
      // Сессию проверяем на каждую операцию: смена пароля или удаление через manage-users.js
      // не отключает уже открытые сокеты.
      const actor = actorFromCookieHeader(socket.handshake.headers.cookie);
      if (!actor) {
        if (typeof ack === "function") ack({ ok: false, status: 401, error: "Session expired" });
        socket.disconnect(true);
        return;
      }
      socket.data.actor = actor;
      const result = await executeCommand(actor, operation);
      if (typeof ack === "function") ack(result);
    } catch (error) {
      console.error("Socket operation error", error);
      if (typeof ack === "function") ack({ ok: false, status: 500, error: "Server error" });
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Layout API listening on http://${HOST || "localhost"}:${PORT}`);
  if (process.env.WOW_ARMORY_AUTOMATIC_REFRESH !== "disabled") {
    armoryScheduler.start();
    void armoryScheduler.refreshNow().catch((error) => {
      console.error("[Armory] Initial refresh failed", error);
    });
  }
});

server.on("close", () => armoryScheduler.stop());
