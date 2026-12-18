const test = require("node:test");
const assert = require("node:assert/strict");

const {
  applyBoardOperation,
  LEGACY_PLAYER_PROGRESS_CATALOG_ID,
  normalizeLayout,
  orderedRaidsForBoard,
  validateLayout
} = require("../.server-dist/shared/domain.js");
const {
  dedupeMidnightRaidLockouts,
  normalizeCurrentMidnightRaid
} = require("../.server-dist/shared/midnightRaids.js");

function player(id, accountId = `account-${id}`) {
  return {
    id,
    accountId,
    name: id,
    realm: "",
    class: "Mage",
    color: "#69CCF0",
    tierToken: null,
    notes: "",
    averageItemLevel: null,
    tierPieces: null,
    availabilityStatus: "tentative",
    gearStatus: id === "p1" ? "ready" : "gearing"
  };
}

function baseLayout() {
  const players = [
    player("p1"),
    player("p2"),
    player("p3"),
    ...Array.from({ length: 8 }, (_, index) => player(`h${index + 1}`))
  ];
  return normalizeLayout({
    version: 10,
    accounts: players.map((item) => ({ id: item.accountId, nickname: item.accountId, server: "" })),
    players,
    boards: [
      { id: "board-a", name: "A", locked: true },
      { id: "board-b", name: "B", locked: false }
    ],
    raids: [
      { id: "raid-a", name: "Raid 1", tier: "board-a", tanks: [], damagers: ["p1"], healers: [] },
      { id: "raid-b1", name: "Raid 1", tier: "board-b", tanks: [], damagers: [], healers: ["h1", "h2", "h3", "h4", "h5", "h6", "h7", ""] },
      { id: "raid-b2", name: "Raid 2", tier: "board-b", tanks: [], damagers: ["p2"], healers: [] }
    ],
    bench: ["p3"]
  });
}

test("schema migration turns legacy bench into complete roster order", () => {
  const state = baseLayout();
  assert.equal(state.schemaVersion, 21);
  assert.equal(state.rosterOrder.length, state.players.length);
  assert.deepEqual(state.bench, state.rosterOrder);
  assert.equal(state.players[0].isGeared, true);
  assert.equal("gearStatus" in state.players[0], false);
  assert.equal("availabilityStatus" in state.players[0], false);
  assert.equal(state.players[0].lockoutStatus, "clear");
  assert.deepEqual(state.players[0].raidLockouts, []);
  assert.equal(state.players[0].lockoutUpdatedAt, null);
  assert.equal(state.players[0].mythicPlusProfile, null);
  assert.equal(state.players[0].lootProfile, "unassigned");
  assert.equal(state.players[0].specialization, null);
  assert.equal(state.players[0].lootProfileLocked, false);
  assert.deepEqual(state.players[0].obtainedLootItemIds, []);
  assert.deepEqual(state.players[0].obtainedLootDifficulties, {});
  assert.equal(state.players[0].seasonProgress[LEGACY_PLAYER_PROGRESS_CATALOG_ID].isGeared, true);
  assert.equal(state.boards[0].optimizationMode, "heroic-split");
  assert.equal(state.boards[0].kind, "raid");
  assert.equal(state.boards[0].lootPriorityLimit, 1);
  assert.equal(state.boards[0].lootCatalogId, "");
  assert.deepEqual(state.boards[0].lootTargetBossIds, []);
  assert.deepEqual(state.boards[0].lootTargetItemIds, []);
  assert.deepEqual(state.boards[0].saveFilters, []);
  assert.deepEqual(state.boards[0].raidOrder, ["raid-a"]);
});

test("whole raids can be reordered without changing their compositions or another board", () => {
  const initial = normalizeLayout({
    ...baseLayout(),
    boards: [
      { id: "board-a", name: "A", locked: true },
      { id: "board-b", name: "B", locked: false }
    ],
    raids: [
      { id: "raid-a", name: "Other board", tier: "board-a", tanks: ["p1"], damagers: [], healers: [] },
      { id: "raid-b1", name: "Raid 1", tier: "board-b", tanks: [], damagers: ["p2"], healers: ["h1"] },
      { id: "raid-b2", name: "Raid 2", tier: "board-b", tanks: [], damagers: ["p3"], healers: ["h2"] },
      { id: "raid-b3", name: "Raid 3", tier: "board-b", tanks: ["h3"], damagers: ["h4", "h5"], healers: ["h6"] }
    ]
  });
  const compositionsBefore = new Map(initial.raids.map((raid) => [raid.id, {
    tanks: raid.tanks,
    damagers: raid.damagers,
    healers: raid.healers
  }]));

  const result = applyBoardOperation(initial, {
    type: "REORDER_RAID",
    boardId: "board-b",
    raidId: "raid-b3",
    targetRaidId: "raid-b1"
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-b").raidOrder, [
    "raid-b3", "raid-b1", "raid-b2"
  ]);
  assert.deepEqual(orderedRaidsForBoard(result.state.raids, result.state.boards.find((board) => board.id === "board-b"))
    .map((raid) => raid.id), ["raid-b3", "raid-b1", "raid-b2"]);
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-a").raidOrder, ["raid-a"]);
  for (const raid of result.state.raids) {
    assert.deepEqual({ tanks: raid.tanks, damagers: raid.damagers, healers: raid.healers }, compositionsBefore.get(raid.id));
  }
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
  assert.equal(result.touchedRoster, false);
});

test("raid order cannot be changed on a locked board", () => {
  const result = applyBoardOperation(baseLayout(), {
    type: "REORDER_RAID",
    boardId: "board-a",
    raidId: "raid-a",
    targetRaidId: null
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "Board is locked");
});

test("schema migration separates loot priority from the class tier family", () => {
  const state = normalizeLayout({
    version: 1,
    accounts: [{ id: "a1", nickname: "A", server: "" }],
    players: [{ ...player("p1", "a1"), class: "Mage", tierToken: "D3" }],
    boards: [],
    raids: [],
    bench: ["p1"]
  });
  assert.equal(state.players[0].lootPriority, 3);
  assert.equal(state.players[0].tierToken, "D3");

  const updated = applyBoardOperation(state, {
    type: "UPDATE_PLAYER",
    playerId: "p1",
    updates: { class: "Warrior", lootPriority: 2 }
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.state.players[0].lootPriority, 2);
  assert.equal(updated.state.players[0].tierToken, "Z2");
});

test("tank is preserved as an explicit loot profile", () => {
  const state = normalizeLayout({
    version: 1,
    accounts: [{ id: "tank-account", nickname: "Tank", server: "" }],
    players: [{
      ...player("tank-player", "tank-account"),
      class: "Death Knight",
      specialization: "Blood",
      lootProfile: "tank",
      lootProfileLocked: true
    }],
    boards: [],
    raids: [],
    bench: ["tank-player"]
  });
  assert.equal(state.players[0].lootProfile, "tank");
  assert.equal(state.players[0].lootProfileLocked, true);
});

test("duplicate Midnight lockouts are merged by raid and difficulty", () => {
  assert.deepEqual(dedupeMidnightRaidLockouts([
    { instance: "The Voidspire", difficulty: "Mythic", killed: 5, total: 6, bosses: ["One"], lastKillAt: 100 },
    { instance: "The Voidspire", difficulty: "Mythic", killed: 6, total: 6, bosses: ["One", "Two"], lastKillAt: 200 },
    { instance: "The Voidspire", difficulty: "Heroic", killed: 6, total: 6, bosses: ["One"], lastKillAt: 150 }
  ]), [
    { instance: "The Voidspire", difficulty: "Mythic", killed: 6, total: 6, bosses: ["One", "Two"], lastKillAt: 200 },
    { instance: "The Voidspire", difficulty: "Heroic", killed: 6, total: 6, bosses: ["One"], lastKillAt: 150 }
  ]);
  assert.equal(normalizeCurrentMidnightRaid("Venomous Abyss"), "The Venomous Abyss");
  assert.equal(normalizeCurrentMidnightRaid("The Tidebound Grotto"), "The Tidebound Grotto");
});

test("season two boards discard season one save filters during migration", () => {
  const state = normalizeLayout({
    ...baseLayout(),
    boards: [{
      id: "board-s2",
      name: "Season 2",
      lootCatalogId: "midnight-s2",
      saveFilters: [
        { instance: "The Voidspire", difficulty: "Heroic" },
        { instance: "The Venomous Abyss", difficulty: "Heroic" },
        { instance: "The Tidebound Grotto", difficulty: "Normal" }
      ]
    }]
  });
  assert.deepEqual(state.boards[0].saveFilters, [
    { instance: "The Venomous Abyss", difficulty: "Heroic" },
    { instance: "The Tidebound Grotto", difficulty: "Normal" }
  ]);
});

test("board save filters are normalized and scoped to one board", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "SET_BOARD_SAVE_FILTERS",
    boardId: "board-b",
    filters: [
      { instance: "The Voidspire", difficulty: "Mythic" },
      { instance: " the voidspire ", difficulty: "mythic" },
      { instance: "The Voidspire", difficulty: "Heroic" },
      { instance: "Liberation of Undermine", difficulty: "Mythic" }
    ]
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-a").saveFilters, []);
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-b").saveFilters, [
    { instance: "The Voidspire", difficulty: "Mythic" },
    { instance: "The Voidspire", difficulty: "Heroic" }
  ]);
  assert.equal(result.state.boards.find((board) => board.id === "board-b").optimizationMode, "heroic-split");
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
  assert.equal(result.touchedRoster, false);
});

test("board optimization mode is explicit and scoped to one board", () => {
  const state = normalizeLayout({
    ...baseLayout(),
    boards: [
      { id: "board-a", name: "A", optimizationMode: "heroic-split", locked: true },
      {
        id: "board-b",
        name: "B",
        optimizationMode: "heroic-split",
        locked: false,
        saveFilters: [{ instance: "The Voidspire", difficulty: "Mythic" }]
      }
    ]
  });
  assert.equal(state.boards.find((board) => board.id === "board-b").optimizationMode, "heroic-split");
  const result = applyBoardOperation(state, {
    type: "SET_BOARD_OPTIMIZATION_MODE",
    boardId: "board-b",
    mode: "mythic-progression"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.boards.find((board) => board.id === "board-a").optimizationMode, "heroic-split");
  assert.equal(result.state.boards.find((board) => board.id === "board-b").optimizationMode, "mythic-progression");
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
  assert.equal(result.touchedRoster, false);
});

test("board loot priority wave is normalized and scoped to one board", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "SET_BOARD_LOOT_PRIORITY_LIMIT",
    boardId: "board-b",
    limit: 3
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.boards.find((board) => board.id === "board-a").lootPriorityLimit, 1);
  assert.equal(result.state.boards.find((board) => board.id === "board-b").lootPriorityLimit, 3);
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
  assert.equal(result.touchedRoster, false);

  const normalized = normalizeLayout({
    ...baseLayout(),
    boards: [{ id: "board-a", name: "A", lootPriorityLimit: 99 }]
  });
  assert.equal(normalized.boards[0].lootPriorityLimit, 1);
});

test("Normal boards migrate to the Normal split profile", () => {
  const state = normalizeLayout({
    version: 1,
    accounts: [],
    players: [],
    boards: [{ id: "normal", name: "NORMAL RAIDS" }],
    raids: []
  });
  assert.equal(state.boards[0].optimizationMode, "normal-split");
});

test("board loot targets are normalized and scoped to one board", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "SET_BOARD_LOOT_TARGETS",
    boardId: "board-b",
    bossIds: ["boss-1", " boss-1 ", "boss-2"],
    itemIds: ["item-1", "item-1", " item-2 "]
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-a").lootTargetBossIds, []);
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-b").lootTargetBossIds, ["boss-1", "boss-2"]);
  assert.deepEqual(result.state.boards.find((board) => board.id === "board-b").lootTargetItemIds, ["item-1", "item-2"]);
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
});

test("board season switch is scoped and clears incompatible loot targets", () => {
  const saved = applyBoardOperation(baseLayout(), {
    type: "SET_BOARD_SAVE_FILTERS",
    boardId: "board-b",
    filters: [{ instance: "The Voidspire", difficulty: "Heroic" }]
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  const targeted = applyBoardOperation(saved.state, {
    type: "SET_BOARD_LOOT_TARGETS",
    boardId: "board-b",
    bossIds: ["midnight-s1-boss"],
    itemIds: ["midnight-s1-item"]
  });
  assert.equal(targeted.ok, true);
  if (!targeted.ok) return;
  const result = applyBoardOperation(targeted.state, {
    type: "SET_BOARD_LOOT_CATALOG",
    boardId: "board-b",
    catalogId: "midnight-s2"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.boards.find((board) => board.id === "board-a").lootCatalogId, "");
  const board = result.state.boards.find((item) => item.id === "board-b");
  assert.equal(board.lootCatalogId, "midnight-s2");
  assert.deepEqual(board.lootTargetBossIds, []);
  assert.deepEqual(board.lootTargetItemIds, []);
  assert.deepEqual(board.saveFilters, []);
  assert.deepEqual(result.touchedBoardIds, ["board-b"]);
  assert.equal(result.touchedRoster, false);
});

test("character gear and API lockouts update roster data without changing board placements", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "UPDATE_PLAYER",
    playerId: "p1",
    updates: {
      isGeared: false,
      lockoutStatus: "partial",
      raidLockouts: [{ instance: "The Voidspire", difficulty: "Heroic", killed: 2, total: 6, bosses: ["One", "Two"], lastKillAt: 123 }],
      lockoutUpdatedAt: 456,
      lootProfile: "healer",
      specialization: "Holy",
      lootProfileLocked: true
    }
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const updated = result.state.players.find((item) => item.id === "p1");
  assert.equal(updated.isGeared, false);
  assert.equal(updated.lockoutStatus, "partial");
  assert.equal(updated.raidLockouts[0].killed, 2);
  assert.equal(updated.lockoutUpdatedAt, 456);
  assert.equal(updated.lootProfile, "healer");
  assert.equal(updated.specialization, "Holy");
  assert.equal(updated.lootProfileLocked, true);
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-a").damagers, ["p1"]);
  assert.equal(result.touchedRoster, true);
  assert.deepEqual(result.touchedBoardIds, []);
});

test("obtained loot is toggled by item identity and remains retry-safe", () => {
  const state = baseLayout();
  const obtained = applyBoardOperation(state, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "p1",
    itemId: "season-trinket",
    obtained: true,
    difficulty: "Normal"
  });
  assert.equal(obtained.ok, true);
  if (!obtained.ok) return;
  assert.deepEqual(obtained.state.players.find((item) => item.id === "p1").obtainedLootItemIds, ["season-trinket"]);
  assert.deepEqual(obtained.state.players.find((item) => item.id === "p1").obtainedLootDifficulties, { "season-trinket": "Normal" });
  assert.equal(obtained.touchedRoster, true);
  const repeated = applyBoardOperation(obtained.state, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "p1",
    itemId: "season-trinket",
    obtained: true,
    difficulty: "Normal"
  });
  assert.equal(repeated.ok, true);
  assert.equal(repeated.state.version, obtained.state.version);
  const removed = applyBoardOperation(obtained.state, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "p1",
    itemId: "season-trinket",
    obtained: false
  });
  assert.equal(removed.ok, true);
  if (!removed.ok) return;
  assert.deepEqual(removed.state.players.find((item) => item.id === "p1").obtainedLootItemIds, []);
  assert.deepEqual(removed.state.players.find((item) => item.id === "p1").obtainedLootDifficulties, {});
});

test("legacy obtained loot marks migrate as Heroic", () => {
  const state = normalizeLayout({
    version: 1,
    accounts: [{ id: "a1", nickname: "A", server: "" }],
    players: [{ ...player("p1", "a1"), obtainedLootItemIds: ["legacy-trinket"] }],
    boards: [],
    raids: []
  });
  assert.deepEqual(state.players[0].obtainedLootDifficulties, { "legacy-trinket": "Heroic" });
  assert.deepEqual(state.players[0].seasonProgress[LEGACY_PLAYER_PROGRESS_CATALOG_ID].obtainedLootDifficulties, { "legacy-trinket": "Heroic" });
});

test("new season progress does not overwrite legacy geared and loot fields", () => {
  const state = baseLayout();
  const lootResult = applyBoardOperation(state, {
    type: "SET_PLAYER_LOOT_OBTAINED",
    playerId: "p1",
    seasonId: "midnight-s2",
    itemId: "new-season-trinket",
    obtained: true,
    difficulty: "Normal"
  });
  assert.equal(lootResult.ok, true);
  if (!lootResult.ok) return;
  const gearedResult = applyBoardOperation(lootResult.state, {
    type: "SET_PLAYER_SEASON_GEARED",
    playerId: "p1",
    seasonId: "midnight-s2",
    isGeared: true
  });
  assert.equal(gearedResult.ok, true);
  if (!gearedResult.ok) return;
  const updated = gearedResult.state.players.find((item) => item.id === "p1");
  assert.equal(updated.isGeared, true);
  assert.deepEqual(updated.obtainedLootItemIds, []);
  assert.deepEqual(updated.seasonProgress["midnight-s2"], {
    isGeared: true,
    obtainedLootDifficulties: { "new-season-trinket": "Normal" }
  });
});

test("a roster drag can place a player on an open board without touching a locked board", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "MOVE_PLAYER",
    playerId: "p1",
    fromContainerId: "roster",
    toContainerId: "raid-b1::damagers",
    boardId: "board-b"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-a").damagers, ["p1"]);
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-b1").damagers, ["p1"]);
});

test("moving inside one board removes the old placement only on that board", () => {
  const state = baseLayout();
  const placed = applyBoardOperation(state, {
    type: "MOVE_PLAYER",
    playerId: "p1",
    fromContainerId: "roster",
    toContainerId: "raid-b1::damagers",
    boardId: "board-b"
  });
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  const moved = applyBoardOperation(placed.state, {
    type: "MOVE_PLAYER",
    playerId: "p1",
    fromContainerId: "raid-b1::damagers",
    toContainerId: "raid-b2::damagers",
    boardId: "board-b"
  });
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.deepEqual(moved.state.raids.find((raid) => raid.id === "raid-a").damagers, ["p1"]);
  assert.deepEqual(moved.state.raids.find((raid) => raid.id === "raid-b1").damagers, [""]);
  assert.deepEqual(moved.state.raids.find((raid) => raid.id === "raid-b2").damagers, ["p2", "p1"]);
});

test("an empty eighth healer slot accepts a player", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "MOVE_PLAYER",
    playerId: "h8",
    fromContainerId: "roster",
    toContainerId: "raid-b1::healers",
    index: 7,
    boardId: "board-b"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-b1").healers, ["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8"]);
});

test("menu assignment cannot place two characters from one account in the same raid", () => {
  const state = baseLayout();
  const added = applyBoardOperation(state, {
    type: "ADD_PLAYER",
    account: { id: "account-p1", nickname: "account-p1", server: "" },
    player: { id: "p1-alt", accountId: "account-p1", name: "p1-alt" }
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  const placedMain = applyBoardOperation(added.state, {
    type: "MOVE_PLAYER",
    playerId: "p1",
    fromContainerId: "roster",
    toContainerId: "raid-b1::damagers",
    boardId: "board-b"
  });
  assert.equal(placedMain.ok, true);
  if (!placedMain.ok) return;
  const placedAlt = applyBoardOperation(placedMain.state, {
    type: "MOVE_PLAYER",
    playerId: "p1-alt",
    fromContainerId: "roster",
    toContainerId: "raid-b1::damagers",
    boardId: "board-b"
  });
  assert.equal(placedAlt.ok, false);
  assert.match(placedAlt.error, /account/i);
});

test("five-player boards allow flexible roles within a five-character group and stay outside raid optimization", () => {
  let result = applyBoardOperation(baseLayout(), {
    type: "ADD_BOARD",
    boardId: "board-party",
    name: "Keys",
    kind: "party"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const partyBoard = result.state.boards.find((board) => board.id === "board-party");
  assert.equal(partyBoard.kind, "party");
  assert.equal(partyBoard.alignByAccount, false);

  result = applyBoardOperation(result.state, { type: "CREATE_RAID", boardId: "board-party", raidId: "party-1" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.raids.find((raid) => raid.id === "party-1").name, "Group 1");

  for (const [playerId, role, targetPlayerId] of [
    ["p1", "tanks", "empty"],
    ["p2", "tanks"],
    ["p3", "damagers"],
    ["h1", "damagers"],
    ["h2", "healers"]
  ]) {
    result = applyBoardOperation(result.state, {
      type: "MOVE_PLAYER",
      playerId,
      fromContainerId: "roster",
      toContainerId: `party-1::${role}`,
      ...(targetPlayerId ? { targetPlayerId } : {}),
      boardId: "board-party"
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
  }

  const fullGroup = applyBoardOperation(result.state, {
    type: "MOVE_PLAYER",
    playerId: "h3",
    fromContainerId: "roster",
    toContainerId: "party-1::healers",
    boardId: "board-party"
  });
  assert.equal(fullGroup.ok, false);
  assert.match(fullGroup.error, /full/i);

  result = applyBoardOperation(result.state, {
    type: "MOVE_PLAYER",
    playerId: "p2",
    fromContainerId: "party-1::tanks",
    toContainerId: "party-1::healers",
    boardId: "board-party"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const flexibleGroup = result.state.raids.find((raid) => raid.id === "party-1");
  assert.deepEqual(flexibleGroup.tanks.filter(Boolean), ["p1"]);
  assert.deepEqual(flexibleGroup.healers.filter(Boolean), ["h2", "p2"]);

  const optimized = applyBoardOperation(result.state, {
    type: "REPLACE_BOARD_RAIDS",
    boardId: "board-party",
    raids: result.state.raids.filter((raid) => raid.tier === "board-party")
  });
  assert.equal(optimized.ok, false);
  assert.match(optimized.error, /cannot be optimized/i);
  assert.deepEqual(validateLayout(result.state), []);
});

test("a command cannot modify a locked board", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "REMOVE_PLAYER",
    playerId: "p1",
    raidId: "raid-a"
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /locked/i);
});

test("deleting a player removes it from the roster and every raid, including locked boards", () => {
  const state = baseLayout();
  const result = applyBoardOperation(state, {
    type: "DELETE_PLAYER",
    playerId: "p1"
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.players.some((player) => player.id === "p1"), false);
  assert.equal(result.state.rosterOrder.includes("p1"), false);
  assert.equal(result.state.raids.some((raid) =>
    [...raid.tanks, ...raid.damagers, ...raid.healers].includes("p1")
  ), false);
  assert.deepEqual(result.touchedBoardIds, ["board-a"]);
  assert.equal(result.touchedRoster, true);
});

test("replacing optimized raids is scoped to one board", () => {
  const state = baseLayout();
  const boardBRaids = state.raids
    .filter((raid) => raid.tier === "board-b")
    .map((raid) => raid.id === "raid-b2" ? { ...raid, damagers: ["p2", "p3"] } : raid);
  const result = applyBoardOperation(state, {
    type: "REPLACE_BOARD_RAIDS",
    boardId: "board-b",
    raids: boardBRaids
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-a").damagers, ["p1"]);
  assert.deepEqual(result.state.raids.find((raid) => raid.id === "raid-b2").damagers, ["p2", "p3"]);
});

test("layout validation detects duplicate placement on one board", () => {
  const state = baseLayout();
  state.raids.find((raid) => raid.id === "raid-b1").damagers.push("p2");
  const issues = validateLayout(state);
  assert.ok(issues.some((issue) => issue.code === "duplicate_player_on_board"));
});
