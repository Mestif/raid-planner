const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { boardOptimizationSignature } = require("../.server-dist/shared/optimizationSignature.js");
const { spawn } = require("node:child_process");
const { io } = require("socket.io-client");
const { hashPassword } = require("../server/auth");

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function waitForServer(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(() => reject(new Error(`Server startup timed out: ${output}`)), 8000);
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
      if (!output.includes("Layout API listening")) return;
      clearTimeout(timeout);
      resolve();
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Server exited during startup with ${code}: ${output}`));
    });
  });
}

function connectSocket(baseUrl, cookie) {
  const socket = io(baseUrl, {
    transports: ["websocket"],
    forceNew: true,
    extraHeaders: { Cookie: cookie }
  });
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function emitCommand(socket, operation) {
  return new Promise((resolve) => socket.emit("operation", operation, resolve));
}

function nextOperation(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Operation broadcast timed out")), 4000);
    socket.once("operation", (operation) => {
      clearTimeout(timeout);
      resolve(operation);
    });
  });
}

function nextOptimizationResult(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Optimization result broadcast timed out")), 4000);
    socket.once("optimization-result", (result) => {
      clearTimeout(timeout);
      resolve(result);
    });
  });
}

function nextPresence(socket, matches = () => true) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      socket.off("presence-changed", onPresence);
    };
    const onPresence = (payload) => {
      if (!matches(payload)) return;
      cleanup();
      resolve(payload);
    };
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Presence broadcast timed out"));
    }, 4000);
    socket.on("presence-changed", onPresence);
  });
}

test("two administrators receive live scoped updates without cross-board conflicts", { timeout: 20000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-live-concurrency-"));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const password = `test-${crypto.randomBytes(16).toString("hex")}`;
  const salt = crypto.randomBytes(24).toString("base64url");
  fs.writeFileSync(path.join(dataDir, "users.json"), JSON.stringify({
    version: 1,
    users: [{
      username: "admin",
      role: "admin",
      password: { salt, hash: hashPassword(password, salt) }
    }, {
      username: "Owner",
      role: "user",
      rosterAccountId: "owner-account",
      password: { salt, hash: hashPassword(password, salt) }
    }]
  }));
  fs.writeFileSync(path.join(dataDir, "layout.json"), JSON.stringify({
    schemaVersion: 2,
    version: 30,
    rosterVersion: 3,
    boardVersions: { "board-a": 5, "board-b": 8 },
    accounts: [
      { id: "account-1", nickname: "One", server: "" },
      { id: "owner-account", nickname: "Owner", server: "" },
      { id: "account-2", nickname: "Other", server: "" }
    ],
    players: [
      { id: "p1", accountId: "account-1", name: "P1", realm: "Silvermoon" },
      { id: "owner-player", accountId: "owner-account", name: "Ownerchar", realm: "Silvermoon" },
      { id: "p2", accountId: "account-2", name: "P2", realm: "Draenor" }
    ],
    boards: [
      { id: "board-a", name: "A", alignByAccount: true, locked: false, lootCatalogId: "midnight-s1" },
      { id: "board-b", name: "B", alignByAccount: true, locked: false }
    ],
    raids: [
      { id: "raid-a", name: "A1", tier: "board-a", tanks: [], damagers: ["p1"], healers: [] },
      { id: "raid-b", name: "B1", tier: "board-b", tanks: [], damagers: [], healers: [] }
    ],
    bench: ["p1", "owner-player", "p2"],
    rosterOrder: ["p1", "owner-player", "p2"]
  }));

  const child = spawn(process.execPath, ["server/server.js"], {
    cwd: path.join(__dirname, ".."),
    env: {
      ...process.env,
      API_PORT: String(port),
      WOW_DATA_DIR: dataDir,
      WOW_USERS_FILE: path.join(dataDir, "users.json"),
      WOW_SESSION_SECRET_FILE: path.join(dataDir, "session-secret")
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let socketA;
  let socketB;
  let socketUser;
  try {
    await waitForServer(child);
    const login = async (role = "admin", username) => {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, username, password })
      });
      assert.equal(response.status, 200);
      const cookie = response.headers.get("set-cookie")?.split(";", 1)[0];
      assert.ok(cookie);
      return cookie;
    };
    const cookieA = await login();
    const cookieB = await login();
    const cookieUser = await login("user", "Owner");

    const manualArmoryStatus = await fetch(`${baseUrl}/api/armory/manual-refresh-status`, {
      headers: { cookie: cookieUser }
    });
    assert.equal(manualArmoryStatus.status, 200);
    assert.deepEqual((await manualArmoryStatus.json()).players, {});
    const forbiddenCharacterRefresh = await fetch(`${baseUrl}/api/armory/players/p2/refresh`, {
      method: "POST",
      headers: { cookie: cookieUser }
    });
    assert.equal(forbiddenCharacterRefresh.status, 403);
    const missingArmoryConfig = await fetch(`${baseUrl}/api/armory/players/owner-player/refresh`, {
      method: "POST",
      headers: { cookie: cookieUser }
    });
    assert.equal(missingArmoryConfig.status, 503);
    const forbiddenLegacyArmoryProxy = await fetch(`${baseUrl}/api/blizzard/equipment-from-server`, {
      method: "POST",
      headers: { cookie: cookieUser, "content-type": "application/json" },
      body: JSON.stringify({ realm: "Silvermoon", characterName: "Ownerchar" })
    });
    assert.equal(forbiddenLegacyArmoryProxy.status, 403);

    const adminUsersResponse = await fetch(`${baseUrl}/api/admin/users`, { headers: { cookie: cookieA } });
    const adminUsers = await adminUsersResponse.json();
    assert.equal(adminUsersResponse.status, 200);
    assert.ok(adminUsers.users.some((user) => user.username === "Owner"));
    assert.equal(JSON.stringify(adminUsers).includes("hash"), false);
    const forbiddenUsersResponse = await fetch(`${baseUrl}/api/admin/users`, { headers: { cookie: cookieUser } });
    assert.equal(forbiddenUsersResponse.status, 403);

    const forbiddenDiscordPublish = await fetch(`${baseUrl}/api/discord/boards/board-a/raids/raid-a`, {
      method: "POST",
      headers: { cookie: cookieUser }
    });
    assert.equal(forbiddenDiscordPublish.status, 403);
    const missingDiscordConfig = await fetch(`${baseUrl}/api/discord/boards/board-a/raids/raid-a`, {
      method: "POST",
      headers: { cookie: cookieA }
    });
    assert.equal(missingDiscordConfig.status, 503);

    const firstManagedPassword = "managed-password-123";
    const secondManagedPassword = "managed-password-456";
    const createdUserResponse = await fetch(`${baseUrl}/api/admin/users`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ username: "NewUser", password: firstManagedPassword })
    });
    assert.equal(createdUserResponse.status, 201);
    const managedLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "NewUser", password: firstManagedPassword })
    });
    assert.equal(managedLoginResponse.status, 200);
    const managedCookie = managedLoginResponse.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(managedCookie);

    const resetPasswordResponse = await fetch(`${baseUrl}/api/admin/users/NewUser/password`, {
      method: "PUT",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ password: secondManagedPassword })
    });
    assert.equal(resetPasswordResponse.status, 200);
    const revokedSessionResponse = await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: managedCookie } });
    assert.equal(revokedSessionResponse.status, 401);
    const oldPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "NewUser", password: firstManagedPassword })
    });
    assert.equal(oldPasswordLogin.status, 401);
    const newPasswordLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "NewUser", password: secondManagedPassword })
    });
    assert.equal(newPasswordLogin.status, 200);
    const temporaryCookie = newPasswordLogin.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(temporaryCookie);
    assert.equal((await newPasswordLogin.json()).mustChangePassword, true);

    // С временным паролем доступны только сессия и смена пароля.
    const blockedLayout = await fetch(`${baseUrl}/api/layout`, { headers: { cookie: temporaryCookie } });
    assert.equal(blockedLayout.status, 403);
    assert.equal((await blockedLayout.json()).code, "PASSWORD_CHANGE_REQUIRED");
    const blockedOperation = await fetch(`${baseUrl}/api/operations`, {
      method: "POST",
      headers: { cookie: temporaryCookie, "content-type": "application/json" },
      body: JSON.stringify({ type: "UPDATE_ACCOUNT", accountId: "x", updates: {}, commandId: "blocked" })
    });
    assert.equal(blockedOperation.status, 403);
    const temporarySocket = io(baseUrl, { transports: ["websocket"], forceNew: true, reconnection: false, extraHeaders: { Cookie: temporaryCookie } });
    const socketError = await new Promise((resolve) => {
      temporarySocket.once("connect", () => resolve(null));
      temporarySocket.once("connect_error", resolve);
    });
    temporarySocket.close();
    assert.match(String(socketError?.message), /Password change required/);
    const temporarySession = await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: temporaryCookie } });
    assert.equal((await temporarySession.json()).mustChangePassword, true);

    const changePassword = (cookie, currentPassword, newPassword) => fetch(`${baseUrl}/api/auth/change-password`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    assert.equal((await changePassword(temporaryCookie, "wrong-password-000", "my-own-password-1")).status, 403);
    assert.equal((await changePassword(temporaryCookie, secondManagedPassword, "short")).status, 400);
    assert.equal((await changePassword(temporaryCookie, secondManagedPassword, secondManagedPassword)).status, 400);
    const changed = await changePassword(temporaryCookie, secondManagedPassword, "my-own-password-1");
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).mustChangePassword, false);
    const newManagedCookie = changed.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(newManagedCookie);
    assert.equal((await fetch(`${baseUrl}/api/layout`, { headers: { cookie: newManagedCookie } })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: temporaryCookie } })).status, 401);
    const temporaryAgain = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "NewUser", password: secondManagedPassword })
    });
    assert.equal(temporaryAgain.status, 401);
    const adminUsersAfterChange = await (await fetch(`${baseUrl}/api/admin/users`, { headers: { cookie: cookieA } })).json();
    assert.equal(adminUsersAfterChange.users.find((user) => user.username === "NewUser").mustChangePassword, false);

    const deletedUserResponse = await fetch(`${baseUrl}/api/admin/users/NewUser`, {
      method: "DELETE",
      headers: { cookie: cookieA }
    });
    assert.equal(deletedUserResponse.status, 200);
    const deletedSessionResponse = await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: newManagedCookie } });
    assert.equal(deletedSessionResponse.status, 401);

    const scheduleCells = Array.from({ length: 7 }, () => Array.from({ length: 3 }, () => ({ time: "", raidId: "", note: "" })));
    scheduleCells[0][0] = { time: "19.00-22.00", raidId: "raid-a", note: "Основной состав" };
    scheduleCells[1][0] = "перерыв";
    const savedSchedule = await fetch(`${baseUrl}/api/schedule`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ cells: scheduleCells })
    });
    assert.equal(savedSchedule.status, 200);
    const scheduleResponse = await fetch(`${baseUrl}/api/schedule`, { headers: { cookie: cookieB } });
    const schedule = await scheduleResponse.json();
    assert.deepEqual(schedule.cells[0][0], { time: "19.00-22.00", raidId: "raid-a", note: "Основной состав" });
    assert.deepEqual(schedule.cells[1][0], { time: "перерыв", raidId: "", note: "" });
    assert.equal(schedule.cells[0].length, 1);
    assert.equal(schedule.cells[6].length, 0);

    socketA = await connectSocket(baseUrl, cookieA);
    const secondAdminPresence = nextPresence(socketA);
    socketB = await connectSocket(baseUrl, cookieB);
    assert.deepEqual((await secondAdminPresence).viewers, [{ username: "admin", role: "admin" }]);

    const userPresence = nextPresence(
      socketA,
      (payload) => payload.viewers?.some((viewer) => viewer.username === "Owner")
    );
    socketUser = await connectSocket(baseUrl, cookieUser);
    assert.deepEqual((await userPresence).viewers, [
      { username: "Owner", role: "user" },
      { username: "admin", role: "admin" }
    ]);

    const hiddenUserPresence = nextPresence(
      socketA,
      (payload) => !payload.viewers?.some((viewer) => viewer.username === "Owner")
    );
    socketUser.emit("presence-active", false);
    assert.deepEqual((await hiddenUserPresence).viewers, [{ username: "admin", role: "admin" }]);

    const visibleUserPresence = nextPresence(
      socketA,
      (payload) => payload.viewers?.some((viewer) => viewer.username === "Owner")
    );
    socketUser.emit("presence-active", true);
    assert.deepEqual((await visibleUserPresence).viewers, [
      { username: "Owner", role: "user" },
      { username: "admin", role: "admin" }
    ]);

    const usersChangedForAdmin = [];
    const usersChangedForUser = [];
    socketA.on("users-changed", (payload) => usersChangedForAdmin.push(payload));
    socketUser.on("users-changed", (payload) => usersChangedForUser.push(payload));

    const initialResponse = await fetch(`${baseUrl}/api/layout`, { headers: { cookie: cookieA } });
    const initial = await initialResponse.json();
    const catalogResponse = await fetch(`${baseUrl}/api/loot-catalog/active`, { headers: { cookie: cookieA } });
    let activeCatalog = await catalogResponse.json();
    assert.equal(catalogResponse.status, 200);
    assert.equal(typeof activeCatalog.version, "string");
    const boardCatalogId = initial.boards.find((board) => board.id === "board-a").lootCatalogId || activeCatalog.id;
    const boardCatalogVersionsResponse = await fetch(`${baseUrl}/api/loot-catalog/versions`, { headers: { cookie: cookieA } });
    const boardCatalogVersions = await boardCatalogVersionsResponse.json();
    const boardCatalogVersion = boardCatalogVersions.versions.find((entry) => entry.catalogId === boardCatalogId);
    assert.ok(boardCatalogVersion);
    const boardCatalogResponse = await fetch(
      `${baseUrl}/api/loot-catalog/${encodeURIComponent(boardCatalogId)}/${encodeURIComponent(boardCatalogVersion.version)}`,
      { headers: { cookie: cookieA } }
    );
    const boardCatalog = await boardCatalogResponse.json();
    assert.equal(boardCatalogResponse.status, 200);
    const uploadedCatalog = {
      ...activeCatalog,
      id: "integration-season",
      version: "integration-1",
      name: "Integration Season"
    };
    const forbiddenCatalogUpload = await fetch(`${baseUrl}/api/admin/loot-catalog/active`, {
      method: "PUT",
      headers: { cookie: cookieUser, "content-type": "application/json" },
      body: JSON.stringify(uploadedCatalog)
    });
    assert.equal(forbiddenCatalogUpload.status, 403);
    const catalogUpload = await fetch(`${baseUrl}/api/admin/loot-catalog/active`, {
      method: "PUT",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify(uploadedCatalog)
    });
    assert.equal(catalogUpload.status, 200);
    activeCatalog = await catalogUpload.json();
    assert.equal(activeCatalog.id, "integration-season");
    assert.notEqual(activeCatalog.id, boardCatalog.id);
    const catalogVersionsResponse = await fetch(`${baseUrl}/api/admin/loot-catalog/versions`, { headers: { cookie: cookieA } });
    const catalogVersions = await catalogVersionsResponse.json();
    assert.equal(catalogVersionsResponse.status, 200);
    assert.equal(catalogVersions.versions.some((entry) => entry.catalogId === activeCatalog.id && entry.version === activeCatalog.version), true);
    const boardARaids = initial.raids.filter((raid) => raid.tier === "board-a");
    const signature = boardOptimizationSignature(
      initial.boards.find((board) => board.id === "board-a"),
      boardARaids,
      initial.players,
      boardCatalog
    );
    const optimizationEvent = nextOptimizationResult(socketUser);
    const savedOptimization = await fetch(`${baseUrl}/api/optimizations/latest`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({
        boardId: "board-a",
        report: { signature, raidSummaries: [{ raidId: "raid-a", conflicts: [] }] },
        scoreVector: [0],
        deviation: 0
      })
    });
    assert.equal(savedOptimization.status, 200);
    assert.equal((await optimizationEvent).boardId, "board-a");
    const userOptimizationResponse = await fetch(`${baseUrl}/api/optimizations/latest?boardId=board-a`, { headers: { cookie: cookieUser } });
    const userOptimization = await userOptimizationResponse.json();
    assert.equal(userOptimizationResponse.status, 200);
    assert.equal(userOptimization.boardName, "A");
    assert.equal(userOptimization.appliedBy, "admin");
    assert.deepEqual(userOptimization.boardRaids, boardARaids);
    const forbiddenOptimizationSave = await fetch(`${baseUrl}/api/optimizations/latest`, {
      method: "POST",
      headers: { cookie: cookieUser, "content-type": "application/json" },
      body: JSON.stringify({ boardId: "board-a" })
    });
    assert.equal(forbiddenOptimizationSave.status, 403);

    const armoryRefresh = (cookie, playerId) => fetch(`${baseUrl}/api/blizzard/equipment-from-server`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ realm: "Realm", characterName: playerId })
    });
    // Прокси Blizzard только для администратора; пользователи обновляются через /api/armory/manual-refresh.
    assert.equal((await armoryRefresh(cookieUser, "p1")).status, 403);
    assert.equal((await armoryRefresh(cookieA, "p1")).status, 503);

    const commandA = `test-${crypto.randomUUID()}`;
    const eventForB = nextOperation(socketB);
    const ackA = await emitCommand(socketA, {
      type: "RENAME_RAID",
      raidId: "raid-a",
      name: "A from admin A",
      concurrencyMode: "scoped",
      baseBoardVersions: { "board-a": initial.boardVersions["board-a"] },
      commandId: commandA,
      clientOpId: commandA
    });
    assert.equal(ackA.ok, true);
    const broadcastA = await eventForB;
    assert.equal(broadcastA.commandId, commandA);
    assert.equal(broadcastA.layoutVersion, 31);

    const commandB = `test-${crypto.randomUUID()}`;
    const eventForA = nextOperation(socketA);
    const ackB = await emitCommand(socketB, {
      type: "CREATE_RAID",
      boardId: "board-b",
      raidId: "raid-b2",
      name: "B2",
      concurrencyMode: "scoped",
      baseBoardVersions: { "board-b": initial.boardVersions["board-b"] },
      commandId: commandB,
      clientOpId: commandB,
      baseVersion: initial.version
    });
    assert.equal(ackB.ok, true);
    const broadcastB = await eventForA;
    assert.equal(broadcastB.commandId, commandB);
    assert.equal(broadcastB.layoutVersion, 32);

    const retryCommand = `test-${crypto.randomUUID()}`;
    const conflict = await emitCommand(socketB, {
      type: "RENAME_RAID",
      raidId: "raid-a",
      name: "A from admin B",
      concurrencyMode: "scoped",
      baseBoardVersions: { "board-a": initial.boardVersions["board-a"] },
      commandId: retryCommand,
      clientOpId: retryCommand
    });
    assert.equal(conflict.status, 409);
    assert.deepEqual(conflict.mismatchedBoardIds, ["board-a"]);

    const retryEventForA = nextOperation(socketA);
    const retried = await emitCommand(socketB, {
      type: "RENAME_RAID",
      raidId: "raid-a",
      name: "A from admin B",
      concurrencyMode: "scoped",
      baseBoardVersions: { "board-a": conflict.currentBoardVersions["board-a"] },
      commandId: retryCommand,
      clientOpId: retryCommand
    });
    assert.equal(retried.ok, true);
    assert.equal((await retryEventForA).commandId, retryCommand);

    const finalResponse = await fetch(`${baseUrl}/api/layout`, { headers: { cookie: cookieB } });
    const finalLayout = await finalResponse.json();
    assert.equal(finalLayout.raids.find((raid) => raid.id === "raid-a").name, "A from admin B");
    assert.ok(finalLayout.raids.some((raid) => raid.id === "raid-b2"));
    assert.equal(finalLayout.boardVersions["board-a"], 7);
    assert.equal(finalLayout.boardVersions["board-b"], 9);

    const sendUserOperation = (operation) => emitCommand(socketUser, {
      ...operation, commandId: crypto.randomUUID()
    });
    const userMoveEvent = nextOperation(socketA);
    assert.equal((await sendUserOperation({
      type: "MOVE_PLAYER", playerId: "owner-player", fromContainerId: "roster", toContainerId: "raid-a::healers"
    })).ok, true);
    assert.equal((await userMoveEvent).playerId, "owner-player");
    assert.equal((await sendUserOperation({
      type: "MOVE_PLAYER", playerId: "p1", fromContainerId: "raid-a::damagers", toContainerId: "raid-b::damagers"
    })).status, 403);
    assert.equal((await sendUserOperation({
      type: "SWAP_PLAYERS", playerAId: "owner-player", playerBId: "p1", boardId: "board-a"
    })).status, 403);
    assert.equal((await sendUserOperation({
      type: "REORDER", containerId: "raid-a::damagers", fromIndex: 0, toIndex: 1
    })).status, 403);
    assert.equal((await emitCommand(socketA, {
      type: "ADD_PLAYER", commandId: crypto.randomUUID(),
      player: { id: "owner-alt", accountId: "owner-account", name: "Owneralt" }
    })).ok, true);
    assert.equal((await sendUserOperation({
      type: "SWAP_PLAYERS", playerAId: "owner-player", playerBId: "owner-alt", boardId: "board-a"
    })).ok, true);
    assert.equal((await sendUserOperation({
      type: "MOVE_PLAYER", playerId: "owner-alt", fromContainerId: "raid-a::healers", toContainerId: "raid-a::damagers"
    })).ok, true);
    assert.equal((await sendUserOperation({
      type: "REORDER", containerId: "raid-a::damagers", playerId: "owner-alt", fromIndex: 0, toIndex: 0, targetPlayerId: "p1"
    })).ok, true);
    const userLayout = await (await fetch(`${baseUrl}/api/layout`, { headers: { cookie: cookieB } })).json();
    assert.deepEqual(userLayout.raids.find((raid) => raid.id === "raid-a").damagers, ["owner-alt", "p1"]);
    assert.deepEqual(userLayout.raids.filter((raid) => raid.tier === "board-b"), finalLayout.raids.filter((raid) => raid.tier === "board-b"));
    assert.equal((await emitCommand(socketA, {
      type: "SET_BOARD_LOCKED", boardId: "board-a", locked: true, commandId: crypto.randomUUID()
    })).ok, true);
    assert.equal((await sendUserOperation({
      type: "REMOVE_PLAYER", playerId: "owner-alt", raidId: "raid-a"
    })).status, 422);
    assert.equal((await emitCommand(socketA, {
      type: "SET_BOARD_LOCKED", boardId: "board-a", locked: false, commandId: crypto.randomUUID()
    })).ok, true);
    assert.equal((await sendUserOperation({
      type: "REMOVE_PLAYER", playerId: "owner-alt", raidId: "raid-a"
    })).ok, true);

    const onboardingPassword = "onboarding-password-123";
    const onboardingUserResponse = await fetch(`${baseUrl}/api/admin/users`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ username: "FirstLogin", password: onboardingPassword, rosterAccountId: null })
    });
    assert.equal(onboardingUserResponse.status, 201);
    for (let attempt = 0; attempt < 40 && usersChangedForAdmin.length === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.ok(usersChangedForAdmin.length > 0, "administrators receive the managed user list");
    assert.equal(usersChangedForUser.length, 0, "regular users must not receive the managed user list");
    const onboardingLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "FirstLogin", password: onboardingPassword })
    });
    assert.equal(onboardingLoginResponse.status, 200);
    assert.equal((await onboardingLoginResponse.clone().json()).rosterAccountId, null);
    const temporaryOnboardingCookie = onboardingLoginResponse.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(temporaryOnboardingCookie);
    // Пароль от администратора временный: сначала игрок задаёт свой.
    const onboardingChange = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: "POST",
      headers: { cookie: temporaryOnboardingCookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: onboardingPassword, newPassword: "first-login-own-password" })
    });
    assert.equal(onboardingChange.status, 200);
    const onboardingCookie = onboardingChange.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(onboardingCookie);
    const onboardingCommandId = `test-${crypto.randomUUID()}`;
    const onboardingAddResponse = await fetch(`${baseUrl}/api/operations`, {
      method: "POST",
      headers: { cookie: onboardingCookie, "content-type": "application/json" },
      body: JSON.stringify({
        type: "ADD_PLAYER",
        account: { id: "first-login-account", nickname: "FirstLogin", server: "" },
        player: {
          id: "first-login-player",
          accountId: "first-login-account",
          name: "Firstmain",
          class: "Mage",
          lootPriority: 1
        },
        concurrencyMode: "scoped",
        baseRosterVersion: userLayout.rosterVersion,
        commandId: onboardingCommandId,
        clientOpId: onboardingCommandId
      })
    });
    assert.equal(onboardingAddResponse.status, 200);
    const linkedSessionResponse = await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: onboardingCookie } });
    assert.equal(linkedSessionResponse.status, 200);
    assert.equal((await linkedSessionResponse.json()).rosterAccountId, "first-login-account");

    const linkedPassword = "linked-password-123";
    const linkedUserResponse = await fetch(`${baseUrl}/api/admin/users`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ username: "LinkedUser", password: linkedPassword, rosterAccountId: "account-1" })
    });
    assert.equal(linkedUserResponse.status, 201);
    const duplicateLinkResponse = await fetch(`${baseUrl}/api/admin/users`, {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ username: "DuplicateLink", password: linkedPassword, rosterAccountId: "account-1" })
    });
    assert.equal(duplicateLinkResponse.status, 409);
    const linkedLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "user", username: "LinkedUser", password: linkedPassword })
    });
    assert.equal(linkedLoginResponse.status, 200);
    const linkedLoginCookie = linkedLoginResponse.headers.get("set-cookie")?.split(";", 1)[0];
    assert.equal((await linkedLoginResponse.clone().json()).rosterAccountId, "account-1");
    const unlinkResponse = await fetch(`${baseUrl}/api/admin/users/LinkedUser/roster-account`, {
      method: "PUT",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ rosterAccountId: null })
    });
    assert.equal(unlinkResponse.status, 200);
    const invalidatedByUnlink = await fetch(`${baseUrl}/api/auth/session`, { headers: { cookie: linkedLoginCookie } });
    assert.equal(invalidatedByUnlink.status, 401);
    for (const username of ["FirstLogin", "LinkedUser"]) {
      const cleanupResponse = await fetch(`${baseUrl}/api/admin/users/${username}`, {
        method: "DELETE",
        headers: { cookie: cookieA }
      });
      assert.equal(cleanupResponse.status, 200);
    }

    const disconnectedUserPresence = nextPresence(
      socketA,
      (payload) => !payload.viewers?.some((viewer) => viewer.username === "Owner")
    );
    socketUser.close();
    socketUser = null;
    assert.deepEqual((await disconnectedUserPresence).viewers, [{ username: "admin", role: "admin" }]);
  } finally {
    socketA?.close();
    socketB?.close();
    socketUser?.close();
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      await exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
