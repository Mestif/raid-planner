const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-auth-"));
process.env.WOW_USERS_FILE = path.join(dataDir, "users.json");
process.env.WOW_SESSION_SECRET_FILE = path.join(dataDir, "session-secret");

const {
  authenticate,
  authorizeOperation,
  createSessionToken,
  hashPassword,
  migrateUserRosterLinks,
  readUsers,
  setUserRosterAccount,
  verifySessionToken,
  writeUsers
} = require("../server/auth");

function passwordRecord(password) {
  const salt = crypto.randomBytes(16).toString("base64url");
  return { salt, hash: hashPassword(password, salt) };
}

fs.writeFileSync(process.env.WOW_USERS_FILE, JSON.stringify({
  version: 1,
  users: [
    { username: "admin", role: "admin", password: passwordRecord("admin-test-password") },
    { username: "Owner", role: "user", password: passwordRecord("user-test-password") }
  ]
}));

test.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

test("server authentication verifies password hashes and signed sessions", () => {
  const actor = authenticate("user", "owner", "user-test-password");
  assert.deepEqual(actor, { role: "user", username: "Owner" });
  assert.equal(authenticate("user", "owner", "wrong"), null);
  const token = createSessionToken(actor);
  assert.deepEqual(verifySessionToken(token), actor);
  const users = readUsers();
  const owner = users.find((user) => user.username === "Owner");
  owner.sessionVersion = 1;
  writeUsers(users);
  assert.equal(verifySessionToken(token), null);
});

test("user authorization is restricted to the matching roster account", () => {
  const state = {
    accounts: [
      { id: "owned", nickname: "Owner" },
      { id: "other", nickname: "SomeoneElse" }
    ],
    players: [
      { id: "owned-player", accountId: "owned" },
      { id: "other-player", accountId: "other" }
    ],
    raids: [{ id: "raid", tanks: [], damagers: ["owned-player"], healers: [] }]
  };
  const actor = { role: "user", username: "Owner" };
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "owned-player",
    updates: { notes: "ok" }
  }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "other-player",
    updates: { notes: "denied" }
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "DELETE_BOARD",
    boardId: "board"
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_BOARD_SAVE_FILTERS",
    boardId: "board",
    filters: [{ instance: "The Voidspire", difficulty: "Mythic" }]
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_BOARD_OPTIMIZATION_MODE",
    boardId: "board",
    mode: "mythic-progression"
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_BOARD_LOOT_TARGETS",
    boardId: "board",
    bossIds: ["boss"],
    itemIds: []
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "owned-player",
    itemId: "trinket",
    obtained: true
  }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "other-player",
    itemId: "trinket",
    obtained: true
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_SEASON_GEARED",
    playerId: "owned-player",
    seasonId: "midnight-s2",
    isGeared: true
  }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_SEASON_GEARED",
    playerId: "other-player",
    seasonId: "midnight-s2",
    isGeared: true
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "DELETE_PLAYER",
    playerId: "owned-player"
  }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "DELETE_PLAYER",
    playerId: "other-player"
  }).ok, false);
  const sanitized = authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "owned-player",
    updates: { notes: "allowed", isGeared: true, averageItemLevel: 999, cachedGear: { forged: true } }
  });
  assert.equal(sanitized.ok, true);
  assert.deepEqual(sanitized.operation.updates, { notes: "allowed", isGeared: true });
});

test("users move and swap only their own characters while board invariants still apply", () => {
  const { ensureState, applyBoardOperation } = require("../server/boardOps");
  const actor = { role: "user", username: "Owner" };
  const state = ensureState({
    accounts: [{ id: "owned", nickname: "Owner" }, { id: "other", nickname: "Other" }],
    players: [
      { id: "main", accountId: "owned", name: "Main" },
      { id: "alt", accountId: "owned", name: "Alt" },
      { id: "foreign", accountId: "other", name: "Foreign" }
    ],
    boards: [{ id: "board", name: "Splits" }, { id: "second", name: "Other board" }],
    raids: [
      { id: "r1", tier: "board", tanks: [], damagers: ["main", "foreign"], healers: [] },
      { id: "r2", tier: "board", tanks: [], damagers: ["alt"], healers: [] },
      { id: "r3", tier: "board", tanks: [], damagers: [], healers: [] },
      { id: "r4", tier: "second", tanks: [], damagers: ["main"], healers: [] }
    ]
  });
  const apply = (operation, input = state) => {
    const authorized = authorizeOperation(input, actor, operation);
    assert.equal(authorized.ok, true);
    return applyBoardOperation(input, authorized.operation);
  };
  const move = { type: "MOVE_PLAYER", playerId: "main", fromContainerId: "r1::damagers", toContainerId: "r3::damagers" };
  const moved = apply(move);
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.state.raids.find((r) => r.id === "r3").damagers, ["main"]);
  assert.equal(moved.state.raids.find((r) => r.id === "r1").damagers.includes("main"), false);
  assert.deepEqual(moved.state.raids.find((r) => r.id === "r4"), state.raids.find((r) => r.id === "r4"));
  const swap = { type: "SWAP_PLAYERS", boardId: "board", playerAId: "main", playerBId: "alt" };
  const swapped = apply(swap);
  assert.equal(swapped.ok, true);
  assert.deepEqual(swapped.state.raids.find((r) => r.id === "r1").damagers, ["alt", "foreign"]);
  assert.deepEqual(swapped.state.raids.find((r) => r.id === "r2").damagers, ["main"]);
  assert.deepEqual(swapped.state.raids.find((r) => r.id === "r4"), state.raids.find((r) => r.id === "r4"));
  assert.equal(apply({ type: "REMOVE_PLAYER", playerId: "main", raidId: "r1" }).ok, true);
  assert.equal(apply({ ...move, toContainerId: "roster" }).ok, true);
  assert.equal(apply({ ...move, toContainerId: "r2::damagers" }).ok, false);
  const reorder = { type: "REORDER", containerId: "r1::damagers", playerId: "main", fromIndex: 1, toIndex: 1, targetPlayerId: null };
  const reordered = apply(reorder);
  assert.equal(reordered.ok, true);
  assert.deepEqual(reordered.state.raids.find((r) => r.id === "r1").damagers, ["foreign", "main"]);
  for (const operation of [
    { ...move, playerId: "foreign" },
    { ...swap, playerBId: "foreign" },
    { ...swap, playerAId: "foreign" },
    { type: "REMOVE_PLAYER", playerId: "foreign", raidId: "r1" },
    { ...reorder, playerId: "foreign" },
    { ...reorder, playerId: undefined },
    { ...reorder, playerId: "" },
    { ...reorder, containerId: "roster" },
    { type: "REPLACE_BOARD_RAIDS", boardId: "board", raids: [] }
  ]) assert.equal(authorizeOperation(state, actor, operation).ok, false, JSON.stringify(operation));
  const locked = { ...state, boards: state.boards.map((b) => ({ ...b, locked: true })) };
  for (const operation of [move, swap, reorder, { type: "REMOVE_PLAYER", playerId: "main", raidId: "r1" }]) {
    assert.equal(apply(operation, locked).ok, false, operation.type);
  }
});

test("stable roster links survive nickname changes and cannot be impersonated", () => {
  assert.equal(setUserRosterAccount("Owner", "stable-account").ok, true);
  const actor = authenticate("user", "owner", "user-test-password");
  assert.equal(actor.rosterAccountId, "stable-account");
  const state = {
    accounts: [
      { id: "stable-account", nickname: "Renamed player" },
      { id: "impostor-account", nickname: "Owner" }
    ],
    players: [
      { id: "stable-player", accountId: "stable-account" },
      { id: "impostor-player", accountId: "impostor-account" }
    ],
    raids: []
  };
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "stable-player",
    updates: { notes: "allowed after rename" }
  }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "impostor-player",
    updates: { notes: "denied despite nickname" }
  }).ok, false);
  assert.equal(setUserRosterAccount("Owner", null).ok, true);
});

test("first character creation requests an atomic roster binding", () => {
  const actor = authenticate("user", "owner", "user-test-password");
  const authorized = authorizeOperation({ accounts: [], players: [], raids: [] }, actor, {
    type: "ADD_PLAYER",
    account: { id: "new-account", nickname: "Owner", server: "" },
    player: { id: "new-player", accountId: "new-account", name: "Main" }
  });
  assert.equal(authorized.ok, true);
  assert.equal(authorized.bindRosterAccountId, "new-account");
});

test("legacy users are linked only when the nickname match is unambiguous", () => {
  const users = readUsers();
  users.push({
    username: "Legacy",
    role: "user",
    sessionVersion: 0,
    password: passwordRecord("legacy-test-password")
  });
  users.push({
    username: "Duplicate",
    role: "user",
    sessionVersion: 0,
    password: passwordRecord("duplicate-test-password")
  });
  writeUsers(users);
  const count = migrateUserRosterLinks({
    accounts: [
      { id: "legacy-account", nickname: "Legacy" },
      { id: "duplicate-a", nickname: "Duplicate" },
      { id: "duplicate-b", nickname: "duplicate" }
    ]
  });
  assert.equal(count, 1);
  assert.equal(readUsers().find((user) => user.username === "Legacy").rosterAccountId, "legacy-account");
  assert.equal(readUsers().find((user) => user.username === "Duplicate").rosterAccountId, undefined);
});

test("users cannot write Armory-only lockout fields themselves", () => {
  const state = {
    accounts: [{ id: "owned", nickname: "Owner" }],
    players: [{ id: "owned-player", accountId: "owned" }],
    raids: []
  };
  const actor = { role: "user", username: "Owner" };
  const forged = authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "owned-player",
    updates: {
      notes: "ok",
      lockoutStatus: "clear",
      raidLockouts: [],
      lockoutUpdatedAt: Date.now()
    }
  });
  assert.equal(forged.ok, true);
  assert.deepEqual(forged.operation.updates, { notes: "ok" });

  const onlyLockouts = authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER",
    playerId: "owned-player",
    updates: { lockoutStatus: "clear", raidLockouts: [] }
  });
  assert.equal(onlyLockouts.ok, false);

  const added = authorizeOperation(state, actor, {
    type: "ADD_PLAYER",
    account: { id: "owned", nickname: "Owner" },
    player: { id: "new-player", accountId: "owned", name: "Alt", lockoutStatus: "clear", raidLockouts: [] }
  });
  assert.equal(added.ok, true);
  assert.equal(added.operation.player.lockoutStatus, undefined);
  assert.equal(added.operation.player.raidLockouts, undefined);

  const admin = authorizeOperation(state, { role: "admin", username: "admin" }, {
    type: "UPDATE_PLAYER",
    playerId: "owned-player",
    updates: { lockoutStatus: "clear" }
  });
  assert.deepEqual(admin.operation.updates, { lockoutStatus: "clear" });
});

test("cached users pick up external edits and isolate caller mutations", () => {
  const before = readUsers();
  before.push({ username: "Ghost", role: "user", password: { salt: "x", hash: "y" } });
  assert.equal(readUsers().some((user) => user.username === "Ghost"), false);

  // Внешний процесс (manage-users.js) переписывает файл напрямую.
  const raw = JSON.parse(fs.readFileSync(process.env.WOW_USERS_FILE, "utf8"));
  raw.users.push({ username: "External", role: "user", password: passwordRecord("external-password") });
  const temporary = `${process.env.WOW_USERS_FILE}.ext.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(raw));
  fs.renameSync(temporary, process.env.WOW_USERS_FILE);
  assert.ok(readUsers().some((user) => user.username === "External"));
  assert.ok(authenticate("user", "external", "external-password"));
});

test("user operations are size-limited, season-checked and respect locked boards", () => {
  const { ensureState } = require("../server/boardOps");
  const actor = { role: "user", username: "Owner" };
  const state = ensureState({
    accounts: [{ id: "owned", nickname: "Owner" }, { id: "other", nickname: "Other" }],
    players: [
      { id: "owned-player", accountId: "owned", name: "Owned" },
      { id: "locked-player", accountId: "owned", name: "Locked" }
    ],
    boards: [{ id: "open", name: "Open", locked: false }, { id: "frozen", name: "Frozen", locked: true }],
    raids: [{ id: "raid", name: "Raid", tier: "frozen", tanks: [], damagers: ["locked-player"], healers: [] }],
    bench: []
  });
  const knownSeasonIds = new Set(["midnight-s1", "midnight-s2"]);

  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER", playerId: "owned-player", updates: { notes: "x".repeat(2001) }
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_PLAYER", playerId: "owned-player", updates: { name: { nested: true } }
  }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "UPDATE_ACCOUNT", accountId: "owned", updates: { server: "s".repeat(65) }
  }).ok, false);

  const added = authorizeOperation(state, actor, {
    type: "ADD_PLAYER",
    account: { id: "owned", nickname: "Owner", server: "", junk: "x".repeat(1000) },
    player: { id: "new-player", accountId: "owned", name: "New", obtainedLootItemIds: ["ok-1", "bad id!"] }
  });
  assert.equal(added.ok, true);
  assert.deepEqual(Object.keys(added.operation.account).sort(), ["id", "nickname", "server"]);
  assert.deepEqual(added.operation.player.obtainedLootItemIds, ["ok-1"]);

  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_LOOT_OBTAINED", playerId: "owned-player", seasonId: "invented-season", itemId: "i1", obtained: true
  }, { knownSeasonIds }).ok, false);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_LOOT_OBTAINED", playerId: "owned-player", seasonId: "midnight-s2", itemId: "i1", obtained: true
  }, { knownSeasonIds }).ok, true);
  assert.equal(authorizeOperation(state, actor, {
    type: "SET_PLAYER_SEASON_GEARED", playerId: "owned-player", seasonId: "x".repeat(200), isGeared: true
  }).ok, false);

  assert.equal(authorizeOperation(state, actor, { type: "DELETE_PLAYER", playerId: "locked-player" }).ok, false);
  assert.equal(authorizeOperation(state, actor, { type: "DELETE_PLAYER", playerId: "owned-player" }).ok, true);
  assert.equal(authorizeOperation(state, { role: "admin", username: "admin" }, {
    type: "DELETE_PLAYER", playerId: "locked-player"
  }).ok, true);
});
