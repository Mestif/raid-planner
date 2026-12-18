const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const moduleCache = new Map();

function loadTypeScriptModule(filename) {
  const absolute = path.resolve(filename);
  if (moduleCache.has(absolute)) return moduleCache.get(absolute).exports;
  const source = fs.readFileSync(absolute, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    },
    fileName: absolute
  }).outputText;
  const loaded = { exports: {} };
  moduleCache.set(absolute, loaded);
  const localRequire = (specifier) => {
    if (!specifier.startsWith(".")) return require(specifier);
    const candidate = path.resolve(path.dirname(absolute), specifier);
    const resolved = fs.existsSync(candidate) ? candidate : `${candidate}.ts`;
    return loadTypeScriptModule(resolved);
  };
  const execute = new Function("exports", "require", "module", "__filename", "__dirname", output);
  execute(loaded.exports, localRequire, loaded, absolute, path.dirname(absolute));
  return loaded.exports;
}

const optimizer = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "splitOptimizer.ts"));
const sandbox = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "optimizationSandbox.ts"));
const reports = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "optimizationReport.ts"));
const playerLoot = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "playerLoot.ts"));
const boardSaves = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "boardSaves.ts"));
const itemLoot = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "itemLootOptimizer.ts"));
const importantLoot = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "importantLootRecipients.ts"));
const trinketCandidates = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "trinketCandidates.ts"));
const trinketDemand = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "trinketDemand.ts"));
const playerSeasonProgress = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "playerSeasonProgress.ts"));
const {
  MIDNIGHT_SEASON_2_LOOT_CATALOG
} = loadTypeScriptModule(path.join(__dirname, "..", "shared", "midnightSeason2PtrLootCatalog.ts"));

function player(id, accountId, name, wowClass, tierToken, lootProfile) {
  return {
    id,
    accountId,
    name,
    realm: "",
    class: wowClass,
    color: "#fff",
    lootPriority: tierToken ? Number.parseInt(tierToken.slice(1), 10) : null,
    tierToken,
    notes: "",
    averageItemLevel: 300,
    tierPieces: 0,
    isGeared: false,
    lockoutStatus: "clear",
    raidLockouts: [],
    lockoutUpdatedAt: null,
    lootProfile,
    obtainedLootItemIds: [],
    obtainedLootDifficulties: {},
    seasonProgress: {}
  };
}

function setSeasonProgress(target, catalog, obtainedLootDifficulties, isGeared = false) {
  target.seasonProgress[catalog.id] = { isGeared, obtainedLootDifficulties };
}

function layoutWithMainCollision() {
  const players = [
    player("a-main", "a", "A-main", "Mage", "D1", "caster"),
    player("a-alt", "a", "A-alt", "Warrior", "Z2", "melee"),
    player("b-main", "b", "B-main", "Priest", "D1", "caster"),
    player("b-alt", "b", "B-alt", "Paladin", "Z2", "melee")
  ];
  return {
    schemaVersion: 6,
    version: 1,
    accounts: [
      { id: "a", nickname: "A", server: "" },
      { id: "b", nickname: "B", server: "" }
    ],
    players,
    boards: [
      { id: "active", name: "Active", locked: false },
      { id: "other", name: "Other", locked: false }
    ],
    raids: [
      { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: ["a-main", "b-main"] },
      { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: ["a-alt", "b-alt"] },
      { id: "other-r1", name: "Other 1", tier: "other", tanks: [], healers: [], damagers: ["a-main"] }
    ],
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1, other: 1 },
    rosterVersion: 1
  };
}

function layoutWithCompositionCollisions() {
  const players = [
    player("t1-r1", "t1", "Tank one", "Warrior", null, "melee"),
    player("t1-r2", "t1", "Tank one alt", "Paladin", null, "melee"),
    player("t2-r1", "t2", "Tank two", "Warrior", null, "melee"),
    player("t2-r2", "t2", "Tank two alt", "Death Knight", null, "melee"),
    player("h1-r1", "h1", "Healer one", "Priest", null, "caster"),
    player("h1-r2", "h1", "Healer one alt", "Druid", null, "caster"),
    player("h2-r1", "h2", "Healer two", "Priest", null, "caster"),
    player("h2-r2", "h2", "Healer two alt", "Shaman", null, "caster"),
    player("d1-r1", "d1", "Damage one", "Mage", null, "caster"),
    player("d1-r2", "d1", "Damage one alt", "Rogue", null, "melee"),
    player("d2-r1", "d2", "Damage two", "Mage", null, "caster"),
    player("d2-r2", "d2", "Damage two alt", "Warrior", null, "melee")
  ];
  players.forEach((item) => { item.isGeared = true; });
  return {
    schemaVersion: 6,
    version: 1,
    accounts: ["t1", "t2", "h1", "h2", "d1", "d2"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids: [
      {
        id: "r1",
        name: "Raid 1",
        tier: "active",
        tanks: ["t1-r1", "t2-r1"],
        healers: ["h1-r1", "h2-r1"],
        damagers: ["d1-r1", "d2-r1"]
      },
      {
        id: "r2",
        name: "Raid 2",
        tier: "active",
        tanks: ["t1-r2", "t2-r2"],
        healers: ["h1-r2", "h2-r2"],
        damagers: ["d1-r2", "d2-r2"]
      }
    ],
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
}

test("optimizer compares main distribution before every lower-priority stage", () => {
  const betterMain = [0, 0, 0, 0, 9999, 9999, 9999, 9999];
  const betterAlt = [1, 0, 0, 0, 0, 0, 0, 0];
  assert.ok(optimizer.compareOptimizationScoreVectors(betterMain, betterAlt) < 0);
  assert.equal(optimizer.isMainTierToken("D1"), true);
  assert.equal(optimizer.isMainTierToken("D2"), false);
  assert.equal(optimizer.getMainPriorityLevel("D8"), 8);
});

test("geared priority-eight characters stay visible but are excluded from loot scoring", () => {
  const geared = player("geared", "a", "Geared", "Mage", "D8", "caster");
  geared.isGeared = true;
  const target = player("target", "b", "Target", "Priest", "D8", "caster");
  const playersById = new Map([[geared.id, geared], [target.id, target]]);
  const diagnostics = optimizer.getOptimizationDiagnostics([
    { id: "r1", tier: "active", tanks: [], healers: [], damagers: [geared.id, target.id] },
    { id: "r2", tier: "active", tanks: [], healers: [], damagers: [] }
  ], playersById);
  const priorityEight = diagnostics.priorities[7];
  assert.equal(diagnostics.priorities.length, 8);
  assert.equal(priorityEight.priority, 8);
  assert.equal(priorityEight.characters, 2);
  assert.equal(priorityEight.gearedCharacters, 1);
  assert.equal(priorityEight.tierConflicts, 0);
  const compositionOnly = optimizer.getOptimizationDiagnostics([
    { id: "r1", tier: "active", tanks: [], healers: [], damagers: [geared.id] },
    { id: "r2", tier: "active", tanks: [], healers: [], damagers: [] }
  ], new Map([[geared.id, geared]]));
  assert.ok(compositionOnly.compositionPenalty > 0);
});

test("priorities below the first loot wave receive residual item scoring", () => {
  const lowOne = player("low-1", "a", "Low one", "Mage", "D4", "caster");
  const lowTwo = player("low-2", "b", "Low two", "Priest", "D4", "caster");
  const raids = [
    { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [lowOne.id, lowTwo.id] },
    { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [] }
  ];
  const playersById = new Map([[lowOne.id, lowOne], [lowTwo.id, lowTwo]]);
  const inactive = optimizer.getOptimizationDiagnostics(raids, playersById, 3);
  const active = optimizer.getOptimizationDiagnostics(raids, playersById, 4);

  assert.equal(inactive.priorities[3].activeForLoot, false);
  assert.equal(inactive.priorities[3].fallbackForLoot, true);
  assert.equal(inactive.priorities[3].characters, 2);
  assert.equal(inactive.priorities[3].gearedCharacters, 0);
  assert.equal(inactive.priorities[3].tierPenalty, 0);
  assert.ok(inactive.priorities[3].itemUtility > 0);
  assert.ok(inactive.compositionPenalty > 0);
  assert.equal(active.priorities[3].activeForLoot, true);
  assert.ok(active.priorities[3].tierPenalty > inactive.priorities[3].tierPenalty);

  const layout = {
    schemaVersion: 6,
    version: 1,
    accounts: [{ id: "a", nickname: "A", server: "" }, { id: "b", nickname: "B", server: "" }],
    players: [lowOne, lowTwo],
    boards: [{ id: "active", name: "Active", locked: false }],
    raids,
    bench: [lowOne.id, lowTwo.id],
    rosterOrder: [lowOne.id, lowTwo.id],
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const report = reports.createOptimizationReport(
    layout,
    layout,
    "active",
    inactive.totalPenalty,
    inactive.totalPenalty,
    3
  );
  assert.equal(report.lootPriorityLimit, 3);
  assert.equal(report.raidSummaries[0].gearTargets, 0);
  assert.equal(report.raidSummaries[0].conflicts.some((conflict) => conflict.startsWith("P4")), false);
});

test("lower loot waves are fallback only when the active wave has no recipient", () => {
  const catalog = {
    schemaVersion: 1,
    id: "strict-fallback-test",
    version: "1",
    name: "Strict fallback test",
    season: "Test",
    bosses: [{
      id: "fallback-boss",
      instance: "Fallback Raid",
      name: "Fallback Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{ id: "fallback-bis", name: "Fallback BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
    }],
    bisRules: [
      { id: "fallback-mage", itemId: "fallback-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] },
      { id: "fallback-priest", itemId: "fallback-bis", rank: 1, classes: ["Priest"], specializations: ["Shadow"] }
    ]
  };
  const main = player("fallback-main", "fallback-a", "Main", "Mage", "D1", "caster");
  const alt = player("fallback-alt", "fallback-b", "Alt", "Priest", "D2", "caster");
  main.specialization = "Frost";
  alt.specialization = "Shadow";
  const players = [main, alt];
  const playersById = new Map(players.map((entry) => [entry.id, entry]));
  const context = { catalog, mode: "heroic-split", targetBossIds: ["fallback-boss"] };
  const withMainRaid = [{ id: "fallback-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [main.id, alt.id] }];
  const altOnlyRaid = [{ id: "fallback-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [alt.id] }];

  const withMain = itemLoot.getItemLootMetrics(withMainRaid, playersById, context);
  const altOnly = itemLoot.getItemLootMetrics(altOnlyRaid, playersById, context);
  assert.ok(withMain.priorities[0].utility > 0);
  assert.equal(withMain.priorities[1].utility, 0);
  assert.ok(altOnly.priorities[1].utility > 0);

  const recipients = importantLoot.buildImportantLootRecipients(catalog, altOnlyRaid, players, context, 1);
  assert.equal(recipients[0].raids[0].activeRecipients, 0);
  assert.equal(recipients[0].raids[0].fallbackPriority, 2);
  assert.equal(recipients[0].raids[0].primaryFallbackRecipients, 1);
  assert.equal(recipients[0].raids[0].recipients[0].fallbackTarget, true);
});

test("Zul'jin profile weighting values physical melee above physical ranged", () => {
  const catalog = {
    schemaVersion: 1,
    id: "profile-weight-test",
    version: "1",
    name: "Profile weight test",
    season: "Test",
    bosses: [{
      id: "guillotine-boss",
      instance: "Profile Raid",
      name: "Profile Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{
        id: "guillotine",
        name: "Zul'jin's Guillotine Technique",
        kind: "trinket",
        slot: "trinket",
        profiles: ["melee", "ranged"],
        profileWeights: { melee: 1.5, ranged: 0.35 }
      }]
    }],
    bisRules: [
      { id: "guillotine-rogue", itemId: "guillotine", rank: 1, classes: ["Rogue"], specializations: ["Outlaw"] },
      { id: "guillotine-hunter", itemId: "guillotine", rank: 1, classes: ["Hunter"], specializations: ["Marksmanship"] }
    ]
  };
  const melee = player("weighted-melee", "weighted-a", "Melee", "Rogue", "D2", "melee");
  const ranged = player("weighted-ranged", "weighted-b", "Ranged", "Hunter", "D1", "ranged");
  melee.specialization = "Outlaw";
  ranged.specialization = "Marksmanship";
  const drop = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split" })[0];

  assert.equal(itemLoot.itemProfileWeight(melee, drop.item), 1.5);
  assert.equal(itemLoot.itemProfileWeight(ranged, drop.item), 0.35);
  assert.ok(itemLoot.itemNeedScore(melee, drop, catalog) > itemLoot.itemNeedScore(ranged, drop, catalog));

  const raid = [{ id: "weighted-raid", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [ranged.id, melee.id] }];
  const metrics = itemLoot.getItemLootMetrics(raid, new Map([[melee.id, melee], [ranged.id, ranged]]), { catalog, mode: "heroic-split" });
  assert.equal(metrics.priorities[0].trinketUtility, 0);
  assert.ok(metrics.priorities[1].trinketUtility > 0);
  const summary = importantLoot.buildImportantLootRecipients(catalog, raid, [melee, ranged], { catalog, mode: "heroic-split" }, 1)[0].raids[0];
  assert.equal(summary.preferredPrimaryActiveRecipients, 0);
  assert.equal(summary.fallbackPriority, 2);
  assert.equal(summary.preferredPrimaryFallbackRecipients, 1);
  assert.equal(summary.recipients.find((recipient) => recipient.playerId === ranged.id).profilePreference, "secondary");
  assert.equal(summary.recipients.find((recipient) => recipient.playerId === melee.id).fallbackTarget, true);
});

test("optimizer spreads preferred P1 BiS trinket recipients before using P2 reserves", () => {
  const catalog = {
    schemaVersion: 1,
    id: "preferred-bis-spread-test",
    version: "1",
    name: "Preferred BiS spread test",
    season: "Test",
    bosses: [{
      id: "guillotine-boss",
      instance: "Profile Raid",
      name: "Profile Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{
        id: "guillotine",
        name: "Zul'jin's Guillotine Technique",
        kind: "trinket",
        slot: "trinket",
        profiles: ["melee", "ranged"],
        profileWeights: { melee: 1.5, ranged: 0.35 }
      }]
    }],
    bisRules: [{ id: "guillotine-rogue", itemId: "guillotine", rank: 1, classes: ["Rogue"], specializations: ["Outlaw"] }]
  };
  const firstMain = player("spread-main-a", "spread-a", "Main A", "Rogue", "V1", "melee");
  const firstAlt = player("spread-alt-a", "spread-a", "Alt A", "Rogue", "V2", "melee");
  const secondMain = player("spread-main-b", "spread-b", "Main B", "Rogue", "V1", "melee");
  const secondAlt = player("spread-alt-b", "spread-b", "Alt B", "Rogue", "V2", "melee");
  const players = [firstMain, firstAlt, secondMain, secondAlt];
  players.forEach((entry) => { entry.specialization = "Outlaw"; });
  const raids = [
    { id: "spread-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [firstAlt.id, secondAlt.id] },
    { id: "spread-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [firstMain.id, secondMain.id] }
  ];
  const playersById = new Map(players.map((entry) => [entry.id, entry]));
  const context = { catalog, mode: "heroic-split", targetBossIds: ["guillotine-boss"] };
  const before = optimizer.getOptimizationDiagnostics(raids, playersById, 1, context);

  assert.equal(before.priorities[0].itemPrimaryBisGaps, 1);
  assert.equal(before.priorities[1].itemPrimaryBisGaps, 0, "P2 reserves are evaluated only where P1 has no preferred claim");

  const layout = {
    schemaVersion: 8,
    version: 1,
    accounts: ["spread-a", "spread-b"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{
      id: "active",
      name: "Heroic",
      locked: false,
      optimizationMode: "heroic-split",
      lootPriorityLimit: 1,
      lootTargetBossIds: ["guillotine-boss"]
    }],
    raids,
    bench: players.map((entry) => entry.id),
    rosterOrder: players.map((entry) => entry.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 83, 12, 1, catalog);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 1, context);

  assert.equal(after.priorities[0].itemPrimaryBisGaps, 0);
  assert.ok(optimizer.compareOptimizationScoreVectors(after.scoreVector, before.scoreVector) < 0);
  assert.deepEqual(
    optimized.raids.map((raid) => raid.damagers.filter((id) => playersById.get(id)?.lootPriority === 1).length),
    [1, 1]
  );
});

test("optimizer spreads primary BiS weapons across the active P1-P2 wave", () => {
  const catalog = {
    schemaVersion: 1,
    id: "weapon-bis-spread-test",
    version: "1",
    name: "Weapon BiS spread test",
    season: "Test",
    bosses: [{
      id: "weapon-boss",
      instance: "Weapon Raid",
      name: "Weapon Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{
        id: "strength-sword",
        name: "Strength BiS Sword",
        kind: "weapon",
        slot: "main_hand",
        weaponType: "two-hand sword",
        primaryStats: ["Strength"],
        eligibleClasses: ["Death Knight"]
      }]
    }],
    bisRules: [{
      id: "unholy-strength-sword",
      itemId: "strength-sword",
      rank: 1,
      classes: ["Death Knight"],
      specializations: ["Unholy"]
    }]
  };
  const firstMain = player("weapon-main-a", "weapon-a", "Main A", "Death Knight", "Z1", "melee");
  const firstReserve = player("weapon-reserve-a", "weapon-a", "Reserve A", "Death Knight", "Z3", "melee");
  const secondMain = player("weapon-main-b", "weapon-b", "Main B", "Death Knight", "Z1", "melee");
  const secondReserve = player("weapon-reserve-b", "weapon-b", "Reserve B", "Death Knight", "Z3", "melee");
  const players = [firstMain, firstReserve, secondMain, secondReserve];
  players.forEach((entry) => { entry.specialization = "Unholy"; });
  const raids = [
    { id: "weapon-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [firstReserve.id, secondReserve.id] },
    { id: "weapon-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [firstMain.id, secondMain.id] }
  ];
  const playersById = new Map(players.map((entry) => [entry.id, entry]));
  const context = { catalog, mode: "heroic-split", targetBossIds: ["weapon-boss"] };
  const before = optimizer.getOptimizationDiagnostics(raids, playersById, 2, context);

  assert.equal(before.priorities[0].itemPrimaryBisGaps, 1);

  const layout = {
    schemaVersion: 8,
    version: 1,
    accounts: ["weapon-a", "weapon-b"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{
      id: "active",
      name: "Heroic P1-P2",
      locked: false,
      optimizationMode: "heroic-split",
      lootPriorityLimit: 2,
      lootTargetBossIds: ["weapon-boss"]
    }],
    raids,
    bench: players.map((entry) => entry.id),
    rosterOrder: players.map((entry) => entry.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 97, 12, 2, catalog);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 2, context);

  assert.equal(after.priorities[0].itemPrimaryBisGaps, 0);
  assert.deepEqual(
    optimized.raids.map((raid) => raid.damagers.filter((id) => playersById.get(id)?.lootPriority === 1).length),
    [1, 1]
  );
});

test("tier need values the 2-set and 4-set breakpoints", () => {
  assert.ok(itemLoot.tierBreakpointNeed(1) > itemLoot.tierBreakpointNeed(0));
  assert.ok(itemLoot.tierBreakpointNeed(3) > itemLoot.tierBreakpointNeed(2));
  assert.equal(itemLoot.tierBreakpointNeed(4), 0);
});

test("a new season starts with no tier, obtained loot or geared flag", () => {
  const target = player("season-player", "season-account", "Season player", "Mage", "D1", "caster");
  target.tierPieces = 4;
  target.isGeared = true;
  target.obtainedLootItemIds = ["old-trinket"];
  target.obtainedLootDifficulties = { "old-trinket": "Heroic" };
  target.cachedGear = {
    averageItemLevel: 300,
    tierPieces: 4,
    items: [{ slot: "HEAD", name: "Old tier", itemLevel: 300, icon: "", quality: "epic", itemId: 10001 }]
  };
  const oldCatalog = { id: "midnight-s1", version: "1", tierItemIds: undefined };
  const newCatalog = { id: "midnight-s2", version: "1", tierItemIds: [20001] };

  const oldSeason = playerSeasonProgress.scopePlayerToLootSeason(target, oldCatalog);
  const newSeason = playerSeasonProgress.scopePlayerToLootSeason(target, newCatalog);
  assert.equal(oldSeason.tierPieces, 4);
  assert.equal(oldSeason.isGeared, true);
  assert.deepEqual(oldSeason.obtainedLootItemIds, ["old-trinket"]);
  assert.equal(newSeason.tierPieces, 0);
  assert.equal(newSeason.isGeared, false);
  assert.deepEqual(newSeason.obtainedLootItemIds, []);

  target.cachedGear.items.push({ slot: "CHEST", name: "New tier", itemLevel: 320, icon: "", quality: "epic", itemId: 20001 });
  assert.equal(playerSeasonProgress.scopePlayerToLootSeason(target, newCatalog).tierPieces, 1);
});

test("item catalog follows selected instance and Normal/Heroic/Mythic profile", () => {
  const normal = itemLoot.selectedCatalogDrops({
    boardName: "Normal splits",
    mode: "normal-split"
  });
  const heroic = itemLoot.selectedCatalogDrops({
    boardName: "Heroic splits",
    saveFilters: [{ instance: "The Dreamrift", difficulty: "Heroic" }]
  });
  const mythic = itemLoot.selectedCatalogDrops({
    boardName: "Mythic progress",
    saveFilters: [{ instance: "The Dreamrift", difficulty: "Mythic" }]
  });
  assert.ok(heroic.length > 0);
  assert.ok(normal.length > 0);
  assert.equal(normal.every((drop) => drop.difficulty === "Normal"), true);
  assert.equal(heroic.every((drop) => drop.instance === "The Dreamrift" && drop.difficulty === "Heroic"), true);
  assert.equal(mythic.every((drop) => drop.itemLevel > heroic[0].itemLevel), true);
  assert.equal(itemLoot.optimizationModeFor({ saveFilters: [{ instance: "The Dreamrift", difficulty: "Mythic" }] }), "mythic-progression");
  assert.equal(itemLoot.optimizationModeFor({
    mode: "heroic-split",
    saveFilters: [{ instance: "The Dreamrift", difficulty: "Mythic" }]
  }), "heroic-split");
});

test("board loot targets restrict the catalog to selected bosses and individual items", () => {
  const catalog = {
    schemaVersion: 1,
    id: "target-test",
    version: "1",
    name: "Target test",
    season: "Test",
    bosses: [
      {
        id: "boss-a",
        instance: "Target Raid",
        name: "Boss A",
        itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
        items: [
          { id: "item-a1", name: "A one", kind: "accessory", slot: "finger" },
          { id: "item-a2", name: "A two", kind: "trinket", slot: "trinket" }
        ]
      },
      {
        id: "boss-b",
        instance: "Target Raid",
        name: "Boss B",
        itemLevel: { Normal: 101, Heroic: 111, Mythic: 121 },
        items: [{ id: "item-b1", name: "B one", kind: "weapon", slot: "main_hand", weaponType: "staff" }]
      }
    ],
    bisRules: []
  };
  const context = {
    catalog,
    saveFilters: [{ instance: "Target Raid", difficulty: "Heroic" }]
  };
  const bossDrops = itemLoot.selectedCatalogDrops({ ...context, targetBossIds: ["boss-a"] });
  const itemDrops = itemLoot.selectedCatalogDrops({ ...context, targetItemIds: ["item-b1"] });
  const combined = itemLoot.selectedCatalogDrops({
    ...context,
    targetBossIds: ["boss-a"],
    targetItemIds: ["item-b1"]
  });

  assert.deepEqual(bossDrops.map((drop) => drop.item.id), ["item-a1", "item-a2"]);
  assert.deepEqual(itemDrops.map((drop) => drop.item.id), ["item-b1"]);
  assert.deepEqual(combined.map((drop) => drop.item.id), ["item-a1", "item-a2", "item-b1"]);
  assert.equal(combined.every((drop) => drop.difficulty === "Heroic"), true);
  const staleSeasonTargets = itemLoot.selectedCatalogDrops({
    ...context,
    saveFilters: [{ instance: "Previous Season Raid", difficulty: "Heroic" }],
    targetBossIds: ["previous-season-boss"],
    targetItemIds: ["previous-season-item"]
  });
  assert.deepEqual(staleSeasonTargets.map((drop) => drop.item.id), ["item-a1", "item-a2", "item-b1"]);
});

test("guaranteed boss loot is counted independently and selected items keep the full pool denominator", () => {
  const catalog = {
    schemaVersion: 1,
    id: "fixed-drop-test",
    version: "1",
    name: "Fixed drop test",
    season: "Test",
    bosses: [{
      id: "fixed-boss",
      instance: "Fixed Raid",
      name: "Fixed Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [
        { id: "shared-a", name: "Shared A", kind: "accessory", slot: "finger" },
        { id: "shared-b", name: "Shared B", kind: "accessory", slot: "finger" },
        { id: "fixed-curio", name: "Fixed Curio", kind: "curio", slot: "head", dropsPerKill: 1 }
      ]
    }],
    bisRules: []
  };
  const players = Array.from({ length: 5 }, (_, index) => player(`fixed-${index}`, `fixed-a-${index}`, `Fixed ${index}`, "Mage", "D1", "caster"));
  const playersById = new Map(players.map((item) => [item.id, item]));
  const raids = [{ id: "fixed-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: players.map((item) => item.id) }];
  const context = { catalog, mode: "heroic-split" };
  const fixed = itemLoot.getItemLootMetrics(raids, playersById, { ...context, targetItemIds: ["fixed-curio"] });
  const shared = itemLoot.getItemLootMetrics(raids, playersById, { ...context, targetItemIds: ["shared-a"] });

  assert.equal(fixed.expectedDrops, 1);
  assert.equal(shared.expectedDrops, 0.5);
});

test("boss-target optimization prioritizes real item coverage and disables generic token-family scoring", () => {
  const catalog = {
    schemaVersion: 1,
    id: "targeted-score-test",
    version: "1",
    name: "Targeted score test",
    season: "Test",
    bosses: [{
      id: "trinket-boss",
      instance: "Target Raid",
      name: "Trinket Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{ id: "target-bis", wowItemId: 90101, name: "Target BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
    }],
    bisRules: [{ id: "mage-target-bis", itemId: "target-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] }]
  };
  const first = player("target-first", "target-a", "First", "Mage", "D1", "caster");
  const second = player("target-second", "target-b", "Second", "Mage", "D1", "caster");
  first.specialization = "Frost";
  second.specialization = "Frost";
  const fillerOne = player("target-filler-one", "target-c", "Filler one", "Warrior", null, "melee");
  const fillerTwo = player("target-filler-two", "target-d", "Filler two", "Warrior", null, "melee");
  fillerOne.isGeared = true;
  fillerTwo.isGeared = true;
  const players = [first, second, fillerOne, fillerTwo];
  const playersById = new Map(players.map((item) => [item.id, item]));
  const stacked = [
    { id: "target-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [first.id, second.id] },
    { id: "target-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [fillerOne.id, fillerTwo.id] }
  ];
  const spread = [
    { ...stacked[0], damagers: [first.id, fillerOne.id] },
    { ...stacked[1], damagers: [second.id, fillerTwo.id] }
  ];
  const context = { catalog, mode: "heroic-split", targetBossIds: ["trinket-boss"] };
  const stackedDiagnostics = optimizer.getOptimizationDiagnostics(stacked, playersById, 1, context);
  const spreadDiagnostics = optimizer.getOptimizationDiagnostics(spread, playersById, 1, context);

  assert.equal(stackedDiagnostics.tierCoverage.applied, false);
  assert.equal(stackedDiagnostics.tierCoverage.penalty, 0);
  assert.ok(spreadDiagnostics.priorities[0].itemCoverage > stackedDiagnostics.priorities[0].itemCoverage);
  assert.equal(spreadDiagnostics.scoreVector[1], 0);
  assert.equal(spreadDiagnostics.scoreVector[2], 0);
  assert.equal(spreadDiagnostics.scoreVector[3], -spreadDiagnostics.priorities[0].trinketItemUtility);
  assert.ok(optimizer.compareOptimizationScoreVectors(spreadDiagnostics.scoreVector, stackedDiagnostics.scoreVector) < 0);

  const fullRaidContext = { catalog, mode: "heroic-split" };
  const fullRaidStacked = optimizer.getOptimizationDiagnostics(stacked, playersById, 1, fullRaidContext);
  const fullRaidSpread = optimizer.getOptimizationDiagnostics(spread, playersById, 1, fullRaidContext);
  assert.equal(itemLoot.usesItemFirstScoring(fullRaidContext), true);
  assert.equal(fullRaidStacked.tierCoverage.applied, true);
  assert.equal(fullRaidSpread.scoreVector[1], 0);
  assert.equal(fullRaidSpread.scoreVector[2], 0);
  assert.equal(fullRaidSpread.scoreVector[3], -fullRaidSpread.priorities[0].trinketItemUtility);
  assert.ok(optimizer.compareOptimizationScoreVectors(fullRaidSpread.scoreVector, fullRaidStacked.scoreVector) < 0);
});

test("full Heroic reports explain unavoidable shortages of true BiS recipients", () => {
  const catalog = {
    schemaVersion: 1,
    id: "full-raid-shortage-test",
    version: "1",
    name: "Full raid shortage test",
    season: "Test",
    bosses: [{
      id: "shortage-boss",
      instance: "Shortage Raid",
      name: "Shortage Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{ id: "shortage-bis", wowItemId: 90201, name: "Rare BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
    }],
    bisRules: [{ id: "mage-shortage-bis", itemId: "shortage-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] }]
  };
  const first = player("shortage-first", "shortage-a", "First", "Mage", "D1", "caster");
  const second = player("shortage-second", "shortage-b", "Second", "Mage", "D2", "caster");
  first.specialization = "Frost";
  second.specialization = "Frost";
  const fillers = [1, 2].map((index) => {
    const filler = player(`shortage-filler-${index}`, `shortage-filler-account-${index}`, `Filler ${index}`, "Warrior", null, "melee");
    filler.isGeared = true;
    return filler;
  });
  const players = [first, second, ...fillers];
  const raids = players.map((entry, index) => ({
    id: `shortage-r${index + 1}`,
    name: `Raid ${index + 1}`,
    tier: "active",
    tanks: [],
    healers: [],
    damagers: [entry.id]
  }));
  const layout = {
    schemaVersion: 16,
    version: 1,
    accounts: players.map((entry) => ({ id: entry.accountId, nickname: entry.name, server: "" })),
    players,
    boards: [{ id: "active", name: "Heroic", locked: false, optimizationMode: "heroic-split", lootPriorityLimit: 2 }],
    raids,
    bench: players.map((entry) => entry.id),
    rosterOrder: players.map((entry) => entry.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const report = reports.createOptimizationReport(layout, layout, "active", 0, 0, 2, catalog);

  assert.ok(report.lootTargetNotes.some((note) => note.includes("Rare BiS · P1–P2 BiS")));
  assert.ok(report.unavoidableNotes.some((note) => note.includes("активных P1–P2 получателей 2 на 4 рейдов")));
});

test("Tidebound Grotto can be optimized independently from The Venomous Abyss", () => {
  const nymrissa = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses.find(
    (boss) => boss.name === "Nymrissa Wavecaller"
  );
  assert.ok(nymrissa);
  const drops = itemLoot.selectedCatalogDrops({
    catalog: MIDNIGHT_SEASON_2_LOOT_CATALOG,
    mode: "heroic-split",
    targetBossIds: [nymrissa.id]
  });
  assert.equal(drops.length, 13);
  assert.deepEqual(new Set(drops.map((drop) => drop.instance)), new Set(["The Tidebound Grotto"]));
  assert.deepEqual(new Set(drops.map((drop) => drop.bossName)), new Set(["Nymrissa Wavecaller"]));
});

test("board save choices are scoped to the selected season catalog", () => {
  const options = boardSaves.getAvailableBoardSaveFilters(
    [],
    [{ instance: "The Voidspire", difficulty: "Heroic" }],
    MIDNIGHT_SEASON_2_LOOT_CATALOG
  );
  assert.equal(options.length, 6);
  assert.deepEqual(new Set(options.map((filter) => filter.instance)), new Set([
    "The Venomous Abyss",
    "The Tidebound Grotto"
  ]));
  assert.deepEqual(
    boardSaves.filterBoardSaveFiltersForCatalog([
      { instance: "The Voidspire", difficulty: "Heroic" },
      { instance: "The Venomous Abyss", difficulty: "Normal" }
    ], MIDNIGHT_SEASON_2_LOOT_CATALOG),
    [{ instance: "The Venomous Abyss", difficulty: "Normal" }]
  );
});

test("item eligibility respects weapon proficiency and discounts unknown gear", () => {
  const drops = itemLoot.selectedCatalogDrops({
    saveFilters: [{ instance: "The Voidspire", difficulty: "Heroic" }]
  });
  const gun = drops.find((drop) => drop.item.id === "averzian-gun");
  const cloth = drops.find((drop) => drop.item.id === "averzian-cloth-waist");
  assert.ok(gun && cloth);
  const hunter = player("hunter", "h", "Hunter", "Hunter", "V1", "ranged");
  const mage = player("mage", "m", "Mage", "Mage", "D1", "ranged");
  hunter.averageItemLevel = 200;
  mage.averageItemLevel = 200;
  assert.ok(itemLoot.itemNeedScore(hunter, gun) > 0);
  assert.equal(itemLoot.itemNeedScore(mage, gun), 0);

  const knownMage = player("known", "k", "Known", "Mage", "D1", "caster");
  knownMage.averageItemLevel = 250;
  const unknownMage = player("unknown", "u", "Unknown", "Mage", "D1", "caster");
  unknownMage.averageItemLevel = null;
  unknownMage.tierPieces = null;
  assert.ok(itemLoot.itemNeedScore(knownMage, cloth) > itemLoot.itemNeedScore(unknownMage, cloth));
  knownMage.obtainedLootItemIds = [cloth.item.id];
  assert.equal(itemLoot.itemNeedScore(knownMage, cloth), 0);
});

test("Season 2 live trinkets respect imported healer and tank specialization eligibility", () => {
  const healerTrinket = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses
    .flatMap((boss) => boss.items)
    .find((item) => item.wowItemId === 270162);
  assert.ok(healerTrinket);

  const holyPaladin = player("holy", "a", "Holy", "Paladin", "Z1", "healer");
  holyPaladin.specialization = "Holy";
  const retPaladin = player("ret", "b", "Ret", "Paladin", "Z1", "melee");
  retPaladin.specialization = "Retribution";
  const unknownHealer = player("unknown-healer", "c", "Unknown healer", "Paladin", "Z1", "healer");

  assert.equal(itemLoot.playerCanUseCatalogItem(holyPaladin, healerTrinket), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(retPaladin, healerTrinket), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(unknownHealer, healerTrinket), true);

  const tankTrinket = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses
    .flatMap((boss) => boss.items)
    .find((item) => item.wowItemId === 270174);
  assert.ok(tankTrinket);
  const vengeance = player("vengeance", "d", "Vengeance", "Demon Hunter", "M1", "tank");
  vengeance.specialization = "Vengeance";
  vengeance.lootProfileLocked = false;
  const havoc = player("havoc", "e", "Havoc", "Demon Hunter", "M1", "melee");
  havoc.specialization = "Havoc";
  havoc.lootProfileLocked = false;
  const manualTank = player("manual-tank", "f", "Manual tank", "Demon Hunter", "M1", "tank");
  manualTank.specialization = "Havoc";
  manualTank.lootProfileLocked = true;

  assert.equal(itemLoot.playerCanUseCatalogItem(vengeance, tankTrinket), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(havoc, tankTrinket), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(manualTank, tankTrinket), true);
  assert.ok(trinketDemand.getPlayerTrinketPlan(vengeance, MIDNIGHT_SEASON_2_LOOT_CATALOG, "Heroic").targets.length > 0);
  assert.ok(trinketDemand.getPlayerTrinketPlan(manualTank, MIDNIGHT_SEASON_2_LOOT_CATALOG, "Heroic").targets.some((target) => target.item.wowItemId === 270175));
});

test("Season 2 weapons require the right primary stat and specialization weapon family", () => {
  const items = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses.flatMap((boss) => boss.items);
  const bardiche = items.find((item) => item.wowItemId === 268215);
  const maze = items.find((item) => item.wowItemId === 268213);
  const amanMuso = items.find((item) => item.wowItemId === 268209);
  assert.ok(bardiche && maze && amanMuso);

  const arms = player("arms", "wa", "Arms", "Warrior", "M1", "melee");
  arms.specialization = "Arms";
  const fury = player("fury", "wf", "Fury", "Warrior", "M1", "melee");
  fury.specialization = "Fury";
  const unholy = player("unholy", "dk", "Unholy", "Death Knight", "Z1", "melee");
  unholy.specialization = "Unholy";
  const marksman = player("marksman", "hm", "Marksman", "Hunter", "V1", "ranged");
  marksman.specialization = "Marksmanship";
  const survival = player("survival", "hs", "Survival", "Hunter", "V1", "melee");
  survival.specialization = "Survival";
  const feral = player("feral", "df", "Feral", "Druid", "M1", "melee");
  feral.specialization = "Feral";
  const windwalker = player("windwalker", "mw", "Windwalker", "Monk", "M1", "melee");
  windwalker.specialization = "Windwalker";
  const mistweaver = player("mistweaver", "mh", "Mistweaver", "Monk", "M1", "melee");
  mistweaver.specialization = "Mistweaver";

  assert.equal(itemLoot.playerCanUseCatalogItem(arms, bardiche), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(unholy, bardiche), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(marksman, bardiche), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(survival, bardiche), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(feral, bardiche), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(windwalker, bardiche), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(mistweaver, bardiche), false);

  assert.equal(itemLoot.playerCanUseCatalogItem(arms, maze), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(unholy, maze), true);
  assert.equal(itemLoot.playerCanUseCatalogItem(marksman, maze), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(arms, amanMuso), false);
  assert.equal(itemLoot.playerCanUseCatalogItem(fury, amanMuso), true);
  assert.equal(itemLoot.playerCatalogBisRank(arms, maze, MIDNIGHT_SEASON_2_LOOT_CATALOG), 1);
  assert.equal(itemLoot.playerCatalogBisRank(marksman, maze, MIDNIGHT_SEASON_2_LOOT_CATALOG), null);
});

test("overall tier coverage spreads lower priorities without worsening the active loot wave", () => {
  const zMainOne = player("z-main-1", "a", "Z main one", "Paladin", "Z1", "melee");
  const zMainTwo = player("z-main-2", "c", "Z main two", "Death Knight", "Z1", "melee");
  const zAlt = player("z-alt", "b", "Z alt", "Warrior", "Z2", "melee");
  const mAlt = player("m-alt", "b", "M alt", "Monk", "M2", "melee");
  const vAlt = player("v-alt", "b", "V alt", "Hunter", "V2", "ranged");
  const players = [zMainOne, zMainTwo, zAlt, mAlt, vAlt];
  const playersById = new Map(players.map((item) => [item.id, item]));
  const stackedRaids = [
    { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [zMainOne.id, zAlt.id] },
    { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [zMainTwo.id, mAlt.id] },
    { id: "r3", name: "Raid 3", tier: "active", tanks: [], healers: [], damagers: [vAlt.id] }
  ];
  const spreadRaids = [
    { ...stackedRaids[0], damagers: [zMainOne.id, mAlt.id] },
    { ...stackedRaids[1], damagers: [zMainTwo.id, vAlt.id] },
    { ...stackedRaids[2], damagers: [zAlt.id] }
  ];
  const stacked = optimizer.getOptimizationDiagnostics(stackedRaids, playersById, 1);
  const spread = optimizer.getOptimizationDiagnostics(spreadRaids, playersById, 1);

  assert.equal(stacked.priorities[0].tierPenalty, spread.priorities[0].tierPenalty);
  assert.equal(stacked.tierCoverage.conflicts, 1);
  assert.equal(stacked.tierCoverage.avoidableGaps, 1);
  assert.equal(spread.tierCoverage.conflicts, 0);
  assert.equal(spread.tierCoverage.avoidableGaps, 0);
  assert.ok(optimizer.compareOptimizationScoreVectors(spread.scoreVector, stacked.scoreVector) < 0);

  const layout = {
    schemaVersion: 8,
    version: 1,
    accounts: ["a", "b", "c"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids: stackedRaids,
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 29, 8, 1);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 1);
  assert.equal(after.priorities[0].tierPenalty, stacked.priorities[0].tierPenalty);
  assert.equal(after.tierCoverage.avoidableGaps, 0);

  const report = reports.createOptimizationReport(layout, layout, "active", stacked.totalPenalty, stacked.totalPenalty, 1);
  assert.ok(report.raidSummaries[0].conflicts.includes("Все P · tier Z ×2"));
  assert.ok(report.tierCoverageNotes.some((note) => note.includes("Tier Z: покрыто 2 из 3")));
});

test("pairwise account swaps move a stacked lower-priority token without rotating P1", () => {
  const zMainOne = player("pair-z-main-1", "a", "Z main one", "Paladin", "Z1", "melee");
  const zMainTwo = player("pair-z-main-2", "c", "Z main two", "Death Knight", "Z1", "melee");
  const mMainOne = player("pair-m-main-1", "d", "M main one", "Druid", "M1", "caster");
  const zAlt = player("pair-z-alt", "b", "Z alt", "Warrior", "Z2", "melee");
  const mMainTwo = player("pair-m-main-2", "b", "M main two", "Monk", "M1", "healer");
  const neutral = player("pair-neutral", "b", "Neutral", "Warrior", null, "melee");
  const fillerTwo = player("pair-filler-2", "e", "Filler two", "", null, "unassigned");
  const fillerThreeA = player("pair-filler-3a", "f", "Filler three A", "", null, "unassigned");
  const fillerThreeB = player("pair-filler-3b", "g", "Filler three B", "", null, "unassigned");
  for (const main of [zMainOne, zMainTwo, mMainOne, mMainTwo]) main.tierPieces = 5;
  for (const compositionOnly of [neutral, fillerTwo, fillerThreeA, fillerThreeB]) compositionOnly.isGeared = true;
  const players = [zMainOne, zMainTwo, mMainOne, zAlt, mMainTwo, neutral, fillerTwo, fillerThreeA, fillerThreeB];
  const raids = [
    { id: "pair-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [zMainOne.id, mMainOne.id, zAlt.id] },
    { id: "pair-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [zMainTwo.id, mMainTwo.id, fillerTwo.id] },
    { id: "pair-r3", name: "Raid 3", tier: "active", tanks: [], healers: [], damagers: [neutral.id, fillerThreeA.id, fillerThreeB.id] }
  ];
  const layout = {
    schemaVersion: 8,
    version: 1,
    accounts: ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids,
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const playersById = new Map(players.map((item) => [item.id, item]));
  const before = optimizer.getOptimizationDiagnostics(raids, playersById, 1);
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 71, 8, 1);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 1);

  assert.equal(before.tierCoverage.avoidableGaps, 1);
  assert.equal(after.tierCoverage.avoidableGaps, 0);
  assert.deepEqual(
    after.priorities[0],
    before.priorities[0],
    "P1 metrics must remain locked while the Z2 character moves"
  );
  assert.equal(optimized.raids.find((raid) => raid.id === "pair-r3").damagers.includes(zAlt.id), true);
});

test("raid viability spreads Mystic Touch before evaluating loot priorities", () => {
  const monkOne = player("monk-1", "m1", "Monk one", "Monk", "M4", "melee");
  const monkTwo = player("monk-2", "m2", "Monk two", "Monk", "M4", "melee");
  const mainOne = player("main-1", "a", "Main one", "Mage", "D1", "caster");
  const mainTwo = player("main-2", "b", "Main two", "Priest", "D1", "caster");
  const players = [monkOne, monkTwo, mainOne, mainTwo];
  const playersById = new Map(players.map((item) => [item.id, item]));
  const stackedRaids = [
    { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [monkOne.id, monkTwo.id, mainOne.id] },
    { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [mainTwo.id] }
  ];
  const coveredRaids = [
    { ...stackedRaids[0], damagers: [monkOne.id, mainOne.id, mainTwo.id] },
    { ...stackedRaids[1], damagers: [monkTwo.id] }
  ];
  const stacked = optimizer.getOptimizationDiagnostics(stackedRaids, playersById, 1);
  const covered = optimizer.getOptimizationDiagnostics(coveredRaids, playersById, 1);

  assert.ok(stacked.viability.avoidableEssentialGaps > covered.viability.avoidableEssentialGaps);
  assert.ok(covered.priorities[0].tierPenalty > stacked.priorities[0].tierPenalty);
  assert.ok(optimizer.compareOptimizationScoreVectors(covered.scoreVector, stacked.scoreVector) < 0);
  assert.ok(covered.totalPenalty < stacked.totalPenalty);

  const layout = {
    schemaVersion: 6,
    version: 1,
    accounts: players.map((item) => ({ id: item.accountId, nickname: item.accountId, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids: stackedRaids,
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const report = reports.createOptimizationReport(layout, layout, "active", stacked.totalPenalty, stacked.totalPenalty, 1);
  assert.ok(report.raidSummaries[1].conflicts.some((conflict) => conflict.includes("Monk")));
  assert.equal(report.rosterWarnings.some((warning) => warning.includes("Monk")), false);

  const shortageLayout = { ...layout, players: players.filter((item) => item.id !== monkTwo.id), raids: [
    stackedRaids[0],
    { ...stackedRaids[1], damagers: [mainTwo.id] }
  ] };
  const shortageReport = reports.createOptimizationReport(shortageLayout, shortageLayout, "active", 0, 0, 1);
  assert.ok(shortageReport.rosterWarnings.some((warning) => warning.includes("Monk")));
});

test("Midnight raid effect catalog includes class buffs and required utility", () => {
  assert.ok(optimizer.getRaidEffectsForClass("Shaman").includes("Skyfury"));
  assert.ok(optimizer.getRaidEffectsForClass("Hunter").includes("Hunter's Mark"));
  assert.ok(optimizer.getRaidEffectsForClass("Paladin").includes("Devotion Aura"));
  assert.ok(optimizer.getRaidEffectsForClass("Rogue").includes("Atrophic Poison"));
  assert.ok(optimizer.getRaidEffectsForClass("Evoker").includes("Blessing of the Bronze"));
  assert.ok(optimizer.getRaidEffectsForClass("Mage").includes("Bloodlust"));
  assert.ok(optimizer.getRaidEffectsForClass("Druid").includes("Combat Resurrection"));
  assert.ok(optimizer.MYTHIC_REQUIRED_RAID_UTILITIES.includes("Demonic Gateway"));
  assert.equal(optimizer.HEROIC_REQUIRED_RAID_UTILITIES.includes("Demonic Gateway"), false);
});

test("Armory specialization inference respects role profiles and manual locks", () => {
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Priest", "Holy", "HEALER"), "healer");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Death Knight", "Blood", "TANK"), "tank");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Warrior", "Protection", null), "tank");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Druid", "Guardian", null), "tank");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Hunter", "Marksmanship", "DAMAGE"), "ranged");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Hunter", "Survival", "DAMAGE"), "melee");
  assert.equal(playerLoot.inferLootProfileFromSpecialization("Shaman", "Elemental", "DAMAGE"), "caster");

  const automatic = playerLoot.getArmoryProfileUpdates(
    { class: "Shaman", lootProfileLocked: false },
    "Restoration",
    "HEALER"
  );
  assert.deepEqual(automatic, { specialization: "Restoration", lootProfile: "healer" });
  const locked = playerLoot.getArmoryProfileUpdates(
    { class: "Shaman", lootProfileLocked: true },
    "Elemental",
    "DAMAGE"
  );
  assert.deepEqual(locked, { specialization: "Elemental" });
  assert.ok(playerLoot.LOOT_PROFILE_OPTIONS.some((option) => option.value === "tank" && option.label === "Танк"));
  assert.equal(optimizer.getDpsArchetypeForPlayer({ class: "Warrior", lootProfile: "tank" }), null);
});

test("board saves match raid instance and difficulty and count a character once", () => {
  const saved = {
    ...player("saved", "a", "Saved", "Mage", "D1", "caster"),
    raidLockouts: [
      { instance: "The Voidspire", difficulty: "Mythic", killed: 2, total: 6, bosses: [], lastKillAt: 1 },
      { instance: "The Voidspire", difficulty: "Mythic", killed: 1, total: 6, bosses: [], lastKillAt: 0 },
      { instance: "The Voidspire", difficulty: "Heroic", killed: 6, total: 6, bosses: [], lastKillAt: 1 }
    ]
  };
  const clear = player("clear", "b", "Clear", "Monk", "M1", "melee");
  const mythic = [{ instance: "The Voidspire", difficulty: "Mythic" }];
  assert.equal(boardSaves.playerHasBoardSave(saved, mythic), true);
  assert.equal(boardSaves.playerHasBoardSave(saved, [{ instance: "The Voidspire", difficulty: "Normal" }]), false);
  assert.equal(boardSaves.countPlayersWithBoardSave([saved, clear], new Set(["saved", "clear"]), [
    ...mythic,
    { instance: "The Voidspire", difficulty: "Heroic" }
  ]), 1);
  assert.deepEqual(
    boardSaves.getPlayerBoardSaveLockouts(saved, mythic).map((lockout) => lockout.difficulty),
    ["Mythic"]
  );
  assert.equal(boardSaves.getPlayerBoardSaveLockouts(saved, mythic)[0].killed, 2);
  assert.deepEqual(
    boardSaves.getPlayerBoardSaveLockouts(saved, [{ instance: "The Dreamrift", difficulty: "Mythic" }]),
    []
  );
});

test("optimizer moves available Monks before locking the active loot wave", () => {
  const players = [
    player("a-monk", "a", "A Monk", "Monk", "M4", "melee"),
    player("a-main", "a", "A Main", "Mage", "D1", "caster"),
    player("a-alt", "a", "A Alt", "Rogue", "M4", "melee"),
    player("b-monk", "b", "B Monk", "Monk", "M4", "melee"),
    player("b-alt", "b", "B Alt", "Warrior", "Z4", "melee"),
    player("b-main", "b", "B Main", "Priest", "D1", "caster")
  ];
  const layout = {
    schemaVersion: 6,
    version: 1,
    accounts: [{ id: "a", nickname: "A", server: "" }, { id: "b", nickname: "B", server: "" }],
    players,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids: [
      { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: ["a-monk", "b-monk"] },
      { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: ["a-main", "b-alt"] },
      { id: "r3", name: "Raid 3", tier: "active", tanks: [], healers: [], damagers: ["a-alt", "b-main"] }
    ],
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const playersById = new Map(players.map((item) => [item.id, item]));
  const before = optimizer.getOptimizationDiagnostics(layout.raids, playersById, 1);
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 91, 18, 1);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 1);

  assert.equal(before.viability.avoidableEssentialGaps, 1);
  assert.equal(after.viability.avoidableEssentialGaps, 0);
  assert.ok(after.viability.missingEssentialEffects < before.viability.missingEssentialEffects);
});

test("staged optimizer spreads priority-one tier, armor and loot profiles without touching other boards", () => {
  const layout = layoutWithMainCollision();
  const playersById = new Map(layout.players.map((item) => [item.id, item]));
  const before = optimizer.getOptimizationDiagnostics(
    layout.raids.filter((raid) => raid.tier === "active"),
    playersById
  );
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 42, 10);
  const after = optimizer.getOptimizationDiagnostics(
    optimized.raids.filter((raid) => raid.tier === "active"),
    playersById
  );

  assert.ok(after.priorities[0].tierConflicts < before.priorities[0].tierConflicts);
  assert.ok(after.priorities[0].armorConflicts < before.priorities[0].armorConflicts);
  assert.ok(after.priorities[0].lootConflicts < before.priorities[0].lootConflicts);
  assert.deepEqual(
    optimized.raids.find((raid) => raid.id === "other-r1"),
    layout.raids.find((raid) => raid.id === "other-r1")
  );
});

test("main healer profile balance is resolved before marginal item utility", () => {
  const miyomi = player("miyomi", "evoker", "Miyomi", "Evoker", "V1", "caster");
  const evokerAlt = player("evoker-alt", "evoker", "Evoker alt", "Evoker", "V3", "healer");
  const monkMain = player("monk-main", "monk", "Monk main", "Monk", "M1", "melee");
  const priestMain = player("priest-main", "priest", "Priest main", "Priest", "D1", "caster");
  const players = [miyomi, evokerAlt, monkMain, priestMain];
  const stackedRaids = [
    { id: "healer-r2", name: "Raid 2", tier: "active", tanks: [], healers: [monkMain.id, miyomi.id], damagers: [] },
    { id: "healer-r4", name: "Raid 4", tier: "active", tanks: [], healers: [evokerAlt.id], damagers: [] },
    { id: "healer-r6", name: "Raid 6", tier: "active", tanks: [], healers: [priestMain.id], damagers: [] }
  ];
  const spreadRaids = [
    { ...stackedRaids[0], healers: [monkMain.id, evokerAlt.id] },
    { ...stackedRaids[1], healers: [miyomi.id] },
    stackedRaids[2]
  ];
  const playersById = new Map(players.map((item) => [item.id, item]));
  const stacked = optimizer.getOptimizationDiagnostics(stackedRaids, playersById, 1);
  const spread = optimizer.getOptimizationDiagnostics(spreadRaids, playersById, 1);

  assert.ok(Math.abs(spread.priorities[0].tierPenalty - stacked.priorities[0].tierPenalty) < 0.000001);
  assert.ok(Math.abs(spread.priorities[0].armorPenalty - stacked.priorities[0].armorPenalty) < 0.000001);
  assert.equal(stacked.viability.mainHealerOverstack, 1);
  assert.equal(stacked.viability.avoidableMainHealerGaps, 1);
  assert.equal(spread.viability.mainHealerOverstack, 0);
  assert.equal(spread.viability.avoidableMainHealerGaps, 0);
  assert.ok(optimizer.compareOptimizationScoreVectors(spread.scoreVector, stacked.scoreVector) < 0);

  const layout = {
    schemaVersion: 16,
    version: 1,
    accounts: ["evoker", "monk", "priest"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false, optimizationMode: "heroic-split" }],
    raids: stackedRaids,
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 42, 18, 1);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById, 1);

  assert.equal(after.viability.mainHealerOverstack, 0);
  assert.equal(after.viability.avoidableMainHealerGaps, 0);
  assert.equal(
    optimized.raids.find((raid) => raid.id === "healer-r4").healers.includes(miyomi.id),
    true
  );
});

test("five main healers are spread across four raids as 2/1/1/1", () => {
  const priorities = [1, 1, 1, 1, 1, 2, 2, 2];
  const players = priorities.map((priority, index) => player(
    `main-healer-${index}`,
    `healer-account-${index}`,
    `Healer ${index + 1}`,
    "Priest",
    `D${priority}`,
    index % 2 === 0 ? "caster" : "melee"
  ));
  const playersById = new Map(players.map((item) => [item.id, item]));
  const stackedRaids = [
    { id: "r1", name: "Raid 1", tier: "active", tanks: [], healers: players.slice(0, 3).map((item) => item.id), damagers: [] },
    { id: "r2", name: "Raid 2", tier: "active", tanks: [], healers: players.slice(3, 5).map((item) => item.id), damagers: [] },
    { id: "r3", name: "Raid 3", tier: "active", tanks: [], healers: [players[5].id], damagers: [] },
    { id: "r4", name: "Raid 4", tier: "active", tanks: [], healers: players.slice(6).map((item) => item.id), damagers: [] }
  ];
  const spreadRaids = [
    { ...stackedRaids[0], healers: [players[0].id, players[1].id] },
    { ...stackedRaids[1], healers: [players[2].id, players[5].id] },
    { ...stackedRaids[2], healers: [players[3].id] },
    { ...stackedRaids[3], healers: [players[4].id, players[6].id, players[7].id] }
  ];

  const stacked = optimizer.getOptimizationDiagnostics(stackedRaids, playersById, 1);
  const spread = optimizer.getOptimizationDiagnostics(spreadRaids, playersById, 1);
  assert.equal(stacked.viability.mainHealerOverstack, 1);
  assert.equal(stacked.viability.avoidableMainHealerGaps, 2);
  assert.equal(spread.viability.mainHealerOverstack, 0);
  assert.equal(spread.viability.avoidableMainHealerGaps, 0);
  assert.ok(optimizer.compareOptimizationScoreVectors(spread.scoreVector, stacked.scoreVector) < 0);
});

test("optimization report identifies conflicts inside the affected raid", () => {
  const layout = layoutWithMainCollision();
  const score = optimizer.getTotalDeviationSA(
    layout.raids.filter((raid) => raid.tier === "active"),
    new Map(layout.players.map((item) => [item.id, item]))
  );
  const report = reports.createOptimizationReport(layout, layout, "active", score, score);
  assert.equal(report.raidSummaries.length, 2);
  assert.ok(report.raidSummaries[0].conflicts.includes("P1 · tier D ×2"));
  assert.equal(report.raidSummaries[0].gearTargets, 2);
});

test("composition conflicts name the characters counted in a class duplicate", () => {
  const warriors = [
    player("warrior-one", "warrior-account-one", "Warrior one", "Warrior", null, "melee"),
    player("warrior-two", "warrior-account-two", "Warrior two", "Warrior", null, "melee"),
    player("warrior-three", "warrior-account-three", "Warrior three", "Warrior", null, "melee")
  ];
  const layout = {
    schemaVersion: 16,
    version: 1,
    accounts: warriors.map((item) => ({ id: item.accountId, nickname: item.name, server: "" })),
    players: warriors,
    boards: [{ id: "active", name: "Active", locked: false }],
    raids: [
      { id: "warrior-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: warriors.map((item) => item.id) },
      { id: "warrior-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [] }
    ],
    bench: warriors.map((item) => item.id),
    rosterOrder: warriors.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };
  const report = reports.createOptimizationReport(layout, layout, "active", 0, 0);

  assert.ok(report.raidSummaries[0].conflicts.includes(
    "Состав · Warrior ×3: Warrior one, Warrior two, Warrior three"
  ));
  assert.equal(report.raidSummaries[0].explanations.length, 1);
  assert.equal(report.raidSummaries[0].explanations[0].title, "Warrior ×3");
  assert.match(report.raidSummaries[0].explanations[0].detail, /Прямой обмен невозможен/);
  const legacyReport = {
    ...report,
    raidSummaries: report.raidSummaries.map((summary, index) => index === 0
      ? { ...summary, conflicts: ["Состав · Warrior ×3"] }
      : summary)
  };
  const refreshed = reports.refreshOptimizationReportDetails(legacyReport, layout, "active");
  assert.ok(refreshed.raidSummaries[0].conflicts.includes(
    "Состав · Warrior ×3: Warrior one, Warrior two, Warrior three"
  ));
  assert.match(refreshed.raidSummaries[0].explanations[0].detail, /той же роли/);
});

test("class imbalance explanation checks concrete same-account raid swaps", () => {
  const players = [
    player("mage-a", "account-a", "Mage A", "Mage", null, "caster"),
    player("rogue-a", "account-a", "Rogue A", "Rogue", null, "melee"),
    player("mage-b", "account-b", "Mage B", "Mage", null, "caster"),
    player("rogue-b", "account-b", "Rogue B", "Rogue", null, "melee"),
    player("mage-c", "account-c", "Mage C", "Mage", null, "caster"),
    player("rogue-c", "account-c", "Rogue C", "Rogue", null, "melee")
  ];
  const layout = {
    schemaVersion: 16,
    version: 1,
    accounts: ["a", "b", "c"].map((suffix) => ({ id: `account-${suffix}`, nickname: suffix, server: "" })),
    players,
    boards: [{ id: "active", name: "Active", locked: false, optimizationMode: "heroic-split" }],
    raids: [
      { id: "class-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: ["mage-a", "mage-b", "mage-c"] },
      { id: "class-r2", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: ["rogue-a", "rogue-b", "rogue-c"] }
    ],
    bench: players.map((item) => item.id),
    rosterOrder: players.map((item) => item.id),
    boardVersions: { active: 1 },
    rosterVersion: 1
  };

  const report = reports.createOptimizationReport(layout, layout, "active", 0, 0);
  const explanation = report.raidSummaries[0].explanations.find((item) => item.title === "Mage ×3");
  assert.ok(explanation);
  assert.ok(explanation.alternativesChecked >= 1);
  assert.match(explanation.detail, /Mage [ABC] ↔ Rogue [ABC] \(Raid 2\)/);
  assert.match(explanation.detail, /Найден допустимый обмен/);
});

test("published optimization signature changes with the board profile", () => {
  const heroic = layoutWithMainCollision();
  heroic.boards = heroic.boards.map((board) => ({ ...board, optimizationMode: "heroic-split" }));
  const mythic = {
    ...heroic,
    boards: heroic.boards.map((board) => ({ ...board, optimizationMode: "mythic-progression" }))
  };
  assert.notEqual(
    reports.getBoardSignature(heroic, "active"),
    reports.getBoardSignature(mythic, "active")
  );
  const obtained = {
    ...heroic,
    players: heroic.players.map((item, index) => index === 0
      ? { ...item, obtainedLootItemIds: ["target-trinket"] }
      : item)
  };
  assert.notEqual(
    reports.getBoardSignature(heroic, "active"),
    reports.getBoardSignature(obtained, "active")
  );
});

test("Heroic is loot-first while Mythic progression is composition-first", () => {
  const layout = layoutWithCompositionCollisions();
  const playersById = new Map(layout.players.map((item) => [item.id, item]));
  const heroic = optimizer.getOptimizationDiagnostics(
    layout.raids,
    playersById,
    2,
    { mode: "heroic-split" }
  );
  const mythic = optimizer.getOptimizationDiagnostics(
    layout.raids,
    playersById,
    2,
    { mode: "mythic-progression" }
  );

  assert.equal(heroic.scoreVector[0], heroic.viabilityPenalty);
  assert.equal(heroic.scoreVector.at(-1), heroic.compositionPenalty);
  assert.equal(mythic.scoreVector[0], mythic.viabilityPenalty);
  assert.equal(mythic.scoreVector[1], mythic.compositionPenalty);
  assert.ok(mythic.totalPenalty > heroic.totalPenalty);
});

test("trinket matrix detects ownership and offers a safe same-account raid swap", () => {
  const catalog = {
    schemaVersion: 1,
    id: "trinket-test",
    version: "1",
    name: "Trinket test",
    season: "Test",
    bosses: [{
      id: "boss-trinket",
      instance: "Target Raid",
      name: "Trinket Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{ id: "bis-trinket", wowItemId: 12345, name: "BiS Trinket", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
    }],
    bisRules: [{ id: "frost-bis", itemId: "bis-trinket", rank: 1, classes: ["Mage"], specializations: ["Frost"] }]
  };
  const source = player("source", "account-a", "Source mage", "Mage", "D1", "caster");
  source.specialization = "Frost";
  const swapCharacter = player("swap", "account-a", "Swap warrior", "Warrior", "Z2", "melee");
  const owner = player("owner", "account-b", "Owner mage", "Mage", "D1", "caster");
  owner.specialization = "Frost";
  owner.cachedGear = {
    averageItemLevel: 110,
    tierPieces: 0,
    items: [{ slot: "TRINKET_1", name: "BiS Trinket", itemLevel: 110, icon: "", quality: "epic", itemId: 12345 }]
  };
  const raids = [
    { id: "raid-one", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [source.id] },
    { id: "raid-two", name: "Raid 2", tier: "active", tanks: [], healers: [], damagers: [swapCharacter.id, owner.id] }
  ];
  const summaries = trinketCandidates.buildTrinketCandidateSummaries(
    catalog,
    raids,
    [source, swapCharacter, owner],
    [{ instance: "Target Raid", difficulty: "Heroic" }]
  );

  assert.equal(summaries.length, 1);
  const sourceCandidate = summaries[0].raids[0].candidates[0];
  const ownerCandidate = summaries[0].raids[1].candidates[0];
  assert.equal(sourceCandidate.playerId, source.id);
  assert.deepEqual(sourceCandidate.swapOptions, [{
    raidId: "raid-two",
    raidName: "Raid 2",
    swapWithPlayerId: swapCharacter.id,
    swapWithPlayerName: swapCharacter.name
  }]);
  assert.equal(ownerCandidate.ownsItem, true);

  owner.cachedGear.items = [];
  const blocked = trinketCandidates.buildTrinketCandidateSummaries(catalog, raids, [source, swapCharacter, owner]);
  assert.deepEqual(blocked[0].raids[0].candidates[0].swapOptions, []);
  setSeasonProgress(owner, catalog, { "bis-trinket": "Heroic" });
  const manual = trinketCandidates.buildTrinketCandidateSummaries(catalog, raids, [source, swapCharacter, owner]);
  assert.equal(manual[0].raids[1].candidates[0].manuallyObtained, true);
});

test("trinket demand prioritizes first copies before upgrades and respects board difficulty", () => {
  const catalog = {
    schemaVersion: 1,
    id: "trinket-difficulty-test",
    version: "1",
    name: "Trinket difficulty test",
    season: "Test",
    bosses: [{
      id: "boss-trinket",
      instance: "Target Raid",
      name: "Trinket Boss",
      itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
      items: [{ id: "bis-trinket", wowItemId: 12345, name: "BiS Trinket", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
    }],
    bisRules: [{ id: "frost-bis", itemId: "bis-trinket", rank: 1, classes: ["Mage"], specializations: ["Frost"] }]
  };
  const fresh = player("fresh", "account-a", "Fresh mage", "Mage", "D1", "caster");
  fresh.specialization = "Frost";
  const normalOwner = player("normal", "account-b", "Normal owner", "Mage", "D1", "caster");
  normalOwner.specialization = "Frost";
  setSeasonProgress(normalOwner, catalog, { "bis-trinket": "Normal" });
  const heroicOwner = player("heroic", "account-c", "Heroic owner", "Mage", "D1", "caster");
  heroicOwner.specialization = "Frost";
  setSeasonProgress(heroicOwner, catalog, { "bis-trinket": "Heroic" });
  const raids = [{ id: "raid", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [normalOwner.id, fresh.id, heroicOwner.id] }];

  const heroic = trinketCandidates.buildTrinketCandidateSummaries(
    catalog, raids, [fresh, normalOwner, heroicOwner], [], [], [], "heroic-split"
  )[0].raids[0].candidates;
  assert.deepEqual(heroic.map((candidate) => [candidate.playerId, candidate.needKind]), [
    ["fresh", "first-copy"],
    ["normal", "upgrade"],
    ["heroic", "complete"]
  ]);

  const normal = trinketCandidates.buildTrinketCandidateSummaries(
    catalog, raids, [fresh, normalOwner, heroicOwner], [], [], [], "normal-split"
  )[0].raids[0].candidates;
  assert.equal(normal.find((candidate) => candidate.playerId === "fresh").ownsItem, false);
  assert.equal(normal.find((candidate) => candidate.playerId === "normal").ownsItem, true);
  assert.equal(normal.find((candidate) => candidate.playerId === "heroic").ownsItem, true);

  const normalDrop = itemLoot.selectedCatalogDrops({ catalog, mode: "normal-split" })[0];
  const heroicDrop = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split" })[0];
  const firstCopyScore = itemLoot.itemNeedScore(fresh, heroicDrop, catalog);
  const upgradeScore = itemLoot.itemNeedScore(normalOwner, heroicDrop, catalog);
  assert.ok(firstCopyScore > upgradeScore && upgradeScore > 0);
  assert.equal(itemLoot.itemNeedScore(normalOwner, normalDrop, catalog), 0);
  assert.equal(itemLoot.itemNeedScore(heroicOwner, heroicDrop, catalog), 0);
});

test("one BiS trinket keeps a main eligible for a distinct second BiS target", () => {
  const catalog = {
    schemaVersion: 1,
    id: "two-trinket-test",
    version: "1",
    name: "Two trinket test",
    season: "Test",
    bosses: [
      {
        id: "first-boss",
        instance: "Target Raid",
        name: "First Boss",
        itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
        items: [{ id: "first-bis", wowItemId: 10001, name: "First BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
      },
      {
        id: "second-boss",
        instance: "Target Raid",
        name: "Second Boss",
        itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
        items: [{ id: "second-bis", wowItemId: 10002, name: "Second BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
      }
    ],
    bisRules: [
      { id: "first-frost-bis", itemId: "first-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] },
      { id: "second-frost-bis", itemId: "second-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] }
    ]
  };
  const main = player("main", "account-main", "Main mage", "Mage", "D1", "caster");
  main.specialization = "Frost";
  setSeasonProgress(main, catalog, { "first-bis": "Heroic" });

  const plan = trinketDemand.getPlayerTrinketPlan(main, catalog, "Heroic");
  const firstDemand = trinketDemand.getPlayerTrinketDemand(main, catalog, "Heroic", "first-bis", plan);
  const secondDemand = trinketDemand.getPlayerTrinketDemand(main, catalog, "Heroic", "second-bis", plan);
  assert.equal(plan.targetSlots, 2);
  assert.equal(plan.ownedAnySlots, 1);
  assert.equal(plan.ownedTargetSlots, 1);
  assert.equal(firstDemand.needKind, "complete");
  assert.equal(secondDemand.needKind, "second-copy");

  const secondDrop = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split" })
    .find((drop) => drop.item.id === "second-bis");
  assert.ok(itemLoot.itemNeedScore(main, secondDrop, catalog) > 0);

  const raids = [{ id: "raid", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [main.id] }];
  const summary = trinketCandidates.buildTrinketCandidateSummaries(
    catalog, raids, [main], [], [], [], "heroic-split"
  ).find((item) => item.item.id === "second-bis");
  assert.equal(summary.raids[0].candidates[0].needKind, "second-copy");
  assert.equal(summary.raids[0].candidates[0].bisOwnedSlots, 1);
  assert.equal(summary.raids[0].candidates[0].bisTargetSlots, 2);
});

test("alternative trinkets are low-value placeholders and do not close true BiS progress", () => {
  const catalog = {
    schemaVersion: 1,
    id: "trinket-alternative-test",
    version: "1",
    name: "Trinket alternative test",
    season: "Test",
    bosses: [
      {
        id: "bis-boss",
        instance: "Target Raid",
        name: "BiS Boss",
        itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
        items: [{ id: "true-bis", wowItemId: 20001, name: "True BiS", kind: "trinket", slot: "trinket", profiles: ["caster"] }]
      },
      {
        id: "alternative-boss",
        instance: "Target Raid",
        name: "Alternative Boss",
        itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
        items: [
          { id: "alternative-one", wowItemId: 20002, name: "Alternative One", kind: "trinket", slot: "trinket", profiles: ["caster"] },
          { id: "alternative-two", wowItemId: 20003, name: "Alternative Two", kind: "trinket", slot: "trinket", profiles: ["caster"] }
        ]
      }
    ],
    bisRules: [
      { id: "frost-true-bis", itemId: "true-bis", rank: 1, classes: ["Mage"], specializations: ["Frost"] },
      { id: "frost-alternative-one", itemId: "alternative-one", rank: 2, classes: ["Mage"], specializations: ["Frost"] },
      { id: "frost-alternative-two", itemId: "alternative-two", rank: 2, classes: ["Mage"], specializations: ["Frost"] }
    ]
  };
  const mage = player("mage", "account-mage", "Mage", "Mage", "D1", "caster");
  mage.specialization = "Frost";

  const freshPlan = trinketDemand.getPlayerTrinketPlan(mage, catalog, "Heroic");
  const bisDemand = trinketDemand.getPlayerTrinketDemand(mage, catalog, "Heroic", "true-bis", freshPlan);
  const alternativeDemand = trinketDemand.getPlayerTrinketDemand(mage, catalog, "Heroic", "alternative-one", freshPlan);
  assert.equal(bisDemand.isAlternative, false);
  assert.equal(bisDemand.needKind, "first-copy");
  assert.equal(alternativeDemand.isAlternative, true);
  assert.equal(alternativeDemand.needKind, "placeholder");

  const drops = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split" });
  const bisDrop = drops.find((drop) => drop.item.id === "true-bis");
  const alternativeDrop = drops.find((drop) => drop.item.id === "alternative-one");
  assert.ok(itemLoot.itemNeedScore(mage, bisDrop, catalog) > itemLoot.itemNeedScore(mage, alternativeDrop, catalog));

  setSeasonProgress(mage, catalog, { "alternative-one": "Heroic" });
  const oneAlternativePlan = trinketDemand.getPlayerTrinketPlan(mage, catalog, "Heroic");
  assert.equal(oneAlternativePlan.ownedAnySlots, 0);
  assert.equal(oneAlternativePlan.ownedTargetSlots, 0);
  assert.equal(oneAlternativePlan.filledSlots, 1);
  assert.equal(
    trinketDemand.getPlayerTrinketDemand(mage, catalog, "Heroic", "alternative-one", oneAlternativePlan).needKind,
    "complete"
  );

  setSeasonProgress(mage, catalog, { "alternative-one": "Heroic", "alternative-two": "Heroic" });
  const fullPlaceholderPlan = trinketDemand.getPlayerTrinketPlan(mage, catalog, "Heroic");
  assert.equal(fullPlaceholderPlan.ownedAnySlots, 0);
  assert.equal(fullPlaceholderPlan.filledSlots, 2);
  assert.equal(
    trinketDemand.getPlayerTrinketDemand(mage, catalog, "Heroic", "true-bis", fullPlaceholderPlan).needKind,
    "rank-upgrade"
  );

  setSeasonProgress(mage, catalog, {});
  const raids = [{ id: "raid", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: [mage.id] }];
  const alternativeSummary = trinketCandidates.buildTrinketCandidateSummaries(
    catalog, raids, [mage], [], [], [], "heroic-split"
  ).find((summary) => summary.item.id === "alternative-one");
  assert.equal(alternativeSummary.targetKind, "alternative");
  assert.equal(alternativeSummary.raids[0].candidates[0].isAlternative, true);
  assert.equal(alternativeSummary.raids[0].candidates[0].needKind, "placeholder");
});

test("main trinket upgrades remain ahead of alt first copies in the shared claim order", () => {
  const mainUpgrade = {
    priority: 1,
    isGeared: false,
    bisRank: 1,
    needKind: "upgrade"
  };
  const altFirstCopy = {
    priority: 2,
    isGeared: false,
    bisRank: 1,
    needKind: "first-copy"
  };
  assert.ok(trinketDemand.compareTrinketClaims(mainUpgrade, altFirstCopy) < 0);
});

test("composition stage spreads raid buffs, role classes and melee/ranged damage", () => {
  const layout = layoutWithCompositionCollisions();
  const playersById = new Map(layout.players.map((item) => [item.id, item]));
  const before = optimizer.getOptimizationDiagnostics(layout.raids, playersById);
  const optimized = sandbox.optimizeBoardLayout(layout, "active", 73, 18);
  const after = optimizer.getOptimizationDiagnostics(optimized.raids, playersById);

  assert.equal(before.composition.duplicateTanks, 1);
  assert.equal(before.composition.duplicateHealers, 1);
  assert.ok(before.composition.missingBuffCoverage > 0);
  assert.ok(before.composition.dpsArchetypeDeviation > 0);
  assert.equal(optimizer.compareOptimizationScoreVectors(before.scoreVector.slice(1), after.scoreVector.slice(1), 40), 0);
  assert.ok(after.compositionPenalty < before.compositionPenalty);
  assert.equal(after.composition.duplicateTanks, 0);
  assert.equal(after.composition.duplicateHealers, 0);
  assert.equal(after.composition.missingBuffCoverage, 0);
  assert.equal(after.composition.dpsArchetypeDeviation, 0);

  const report = reports.createOptimizationReport(layout, optimized, "active", before.totalPenalty, after.totalPenalty);
  assert.equal(report.raidSummaries[0].meleeDamagers, 1);
  assert.equal(report.raidSummaries[0].rangedDamagers, 1);
});

function stage2Catalog() {
  return {
    schemaVersion: 1,
    id: "stage-a-test",
    version: "1",
    name: "Stage A test",
    season: "Test",
    tierItemIds: [9001, 9002],
    bosses: [{
      id: "boss-a",
      instance: "The Venomous Abyss",
      name: "Nek'zali the Soulcoiler",
      itemLevel: { Normal: 292, Heroic: 305, Mythic: 318 },
      items: [
        { id: "ring-a", name: "Ring A", kind: "accessory", slot: "finger" },
        { id: "ring-b", name: "Ring B", kind: "accessory", slot: "finger" }
      ]
    }, {
      id: "boss-b",
      instance: "The Venomous Abyss",
      name: "Sszorak",
      itemLevel: { Normal: 298, Heroic: 311, Mythic: 324 },
      items: [
        { id: "token-legs", name: "Legs Token", kind: "tier", slot: "legs", armorType: "Cloth" },
        { id: "token-head", name: "Head Token", kind: "tier", slot: "head", armorType: "Cloth" }
      ]
    }],
    bisRules: []
  };
}

test("weekly boss saves remove loot rights and extra drops only for the saved boss", () => {
  const catalog = stage2Catalog();
  const now = Date.UTC(2026, 11, 15, 12);
  const players = Array.from({ length: 5 }, (_, index) => {
    const item = player(`save-${index}`, `save-a-${index}`, `Save ${index}`, "Mage", "D1", "caster");
    item.cachedGear = { averageItemLevel: 280, maximumItemLevel: 280, tierPieces: 0, items: [], setBonuses: [], fetchedAt: now };
    item.averageItemLevel = 280;
    return item;
  });
  const savedThisWeek = { id: 1, name: "Nek'zali the Soulcoiler", killed: true, lastKillAt: now - 60_000, completedCount: 3 };
  players[0].raidLockouts = [{
    instance: "The Venomous Abyss", difficulty: "Heroic", killed: 1, total: 8, bosses: [], lastKillAt: now - 60_000,
    bossDetails: [savedThisWeek]
  }];
  // A kill from before this week's reset is stale and must not block loot.
  players[1].raidLockouts = [{
    instance: "The Venomous Abyss", difficulty: "Heroic", killed: 1, total: 8, bosses: [], lastKillAt: now - 8 * 86_400_000,
    bossDetails: [{ ...savedThisWeek, lastKillAt: now - 8 * 86_400_000 }]
  }];
  // A Normal save does not lock Heroic loot.
  players[2].raidLockouts = [{
    instance: "The Venomous Abyss", difficulty: "Normal", killed: 1, total: 8, bosses: [], lastKillAt: now - 60_000,
    bossDetails: [savedThisWeek]
  }];
  const playersById = new Map(players.map((item) => [item.id, item]));
  const raids = [{ id: "s-r1", name: "Raid 1", tier: "active", tanks: [], healers: [], damagers: players.map((item) => item.id) }];
  const context = { catalog, mode: "heroic-split", now, region: "eu" };
  const metrics = itemLoot.getItemLootMetrics(raids, playersById, { ...context, targetBossIds: ["boss-a"] });
  assert.equal(metrics.savedBossKills, 1);
  assert.equal(metrics.expectedDrops, 0.8);
  const other = itemLoot.getItemLootMetrics(raids, playersById, { ...context, targetBossIds: ["boss-b"] });
  assert.equal(other.savedBossKills, 0);
  assert.equal(other.expectedDrops, 1);

  const recipients = importantLoot.buildImportantLootRecipients(catalog, raids, players, { ...context, targetBossIds: ["boss-a"] }, 8);
  const ringRecipients = recipients.find((entry) => entry.item.id === "ring-a");
  assert.ok(ringRecipients, "ring recipients are listed");
  const names = JSON.stringify(ringRecipients);
  assert.ok(!names.includes("save-0"), "saved character is not a recipient");
  assert.ok(names.includes("save-1"), "stale save does not block loot");
});

test("raid drops are valued at their upgrade-track ceiling against equipped tracks", () => {
  const catalog = stage2Catalog();
  const drop = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split", targetItemIds: ["ring-a"] })[0];
  assert.equal(itemLoot.catalogUpgradeTracks(catalog).ceiling.Heroic, 321);
  assert.equal(itemLoot.equippedUpgradeTrack("Heroic Venomcursed"), "Heroic");
  assert.equal(itemLoot.equippedUpgradeTrack("Mythic+ Ascendant Venomforged: Myth"), "Mythic");
  assert.equal(itemLoot.equippedUpgradeTrack("Mythic+"), null);
  const ring = (level, upgradeLabel) => ({ slot: "FINGER_1", name: "Old Ring", itemLevel: level, upgradeLabel });
  const withGear = (id, items) => {
    const item = player(id, `acc-${id}`, id, "Mage", "D1", "caster");
    item.cachedGear = { averageItemLevel: 300, maximumItemLevel: 310, tierPieces: 0, items, setBonuses: [], fetchedAt: 1 };
    return item;
  };
  // Maxed Champion-track ring at 308: base Heroic 305 looks like a downgrade, but it upgrades to 321.
  const champion = withGear("champion", [ring(308, "Normal"), ring(308, "Normal")]);
  assert.ok(itemLoot.itemNeedScore(champion, drop, catalog) > 0);
  // A Hero-track ring at 308 already reaches 321: the same drop adds nothing.
  const hero = withGear("hero", [ring(308, "Heroic"), ring(308, "Heroic")]);
  assert.equal(itemLoot.itemNeedScore(hero, drop, catalog), 0);
  // Previous-season gear keeps its real level.
  const old = withGear("old", [ring(289, "Mythic Sporefused: Myth"), ring(289, "Mythic Sporefused: Myth")]);
  assert.ok(itemLoot.itemNeedScore(old, drop, catalog) > itemLoot.itemNeedScore(champion, drop, catalog));
});

test("tier tokens only carry set-bonus value for slots without a set piece", () => {
  const catalog = stage2Catalog();
  const drops = itemLoot.selectedCatalogDrops({ catalog, mode: "heroic-split", targetBossIds: ["boss-b"] });
  const legs = drops.find((drop) => drop.item.id === "token-legs");
  const head = drops.find((drop) => drop.item.id === "token-head");
  const mage = player("tier-mage", "tier-acc", "Tier Mage", "Mage", "D1", "caster");
  mage.tierPieces = 1;
  mage.cachedGear = {
    averageItemLevel: 321, maximumItemLevel: 321, tierPieces: 1, setBonuses: [], fetchedAt: 1,
    items: [
      { slot: "LEGS", name: "Set Legs", itemLevel: 321, itemId: 9001, upgradeLabel: "Heroic" },
      { slot: "HEAD", name: "Plain Helm", itemLevel: 321, upgradeLabel: "Heroic" }
    ]
  };
  assert.equal(itemLoot.tierTokenBreakpointNeed(mage, legs.item, catalog), 0);
  assert.equal(itemLoot.tierTokenBreakpointNeed(mage, head.item, catalog), 140);
  assert.equal(itemLoot.itemNeedScore(mage, legs, catalog), 0, "legs already have the set piece at the same track");
  assert.ok(itemLoot.itemNeedScore(mage, head, catalog) >= 140, "head token completes the 2-set");
});
