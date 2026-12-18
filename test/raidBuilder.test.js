const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const highsLoader = require("highs");

const moduleCache = new Map();
function loadTypeScriptModule(filename) {
  const absolute = path.resolve(filename);
  if (moduleCache.has(absolute)) return moduleCache.get(absolute).exports;
  const output = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absolute
  }).outputText;
  const loaded = { exports: {} };
  moduleCache.set(absolute, loaded);
  const localRequire = (specifier) => {
    if (!specifier.startsWith(".")) return require(specifier);
    const candidate = path.resolve(path.dirname(absolute), specifier);
    return loadTypeScriptModule(fs.existsSync(candidate) ? candidate : `${candidate}.ts`);
  };
  new Function("exports", "require", "module", "__filename", "__dirname", output)(
    loaded.exports, localRequire, loaded, absolute, path.dirname(absolute)
  );
  return loaded.exports;
}

const builder = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "raidBuilder.ts"));

const catalog = {
  schemaVersion: 1,
  id: "builder-test",
  version: "1",
  name: "Builder test",
  season: "Test",
  bosses: [{
    id: "boss",
    instance: "Builder Raid",
    name: "Builder Boss",
    itemLevel: { Normal: 100, Heroic: 110, Mythic: 120 },
    items: [
      { id: "cloth-head", name: "Cloth Head", kind: "armor", slot: "head", armorType: "Cloth" },
      { id: "mail-head", name: "Mail Head", kind: "armor", slot: "head", armorType: "Mail" }
    ]
  }],
  bisRules: []
};

function character(id, accountId, wowClass, lootProfile, priority, itemLevel = 90) {
  return {
    id, accountId, name: id, realm: "", class: wowClass, color: "#fff",
    lootPriority: priority, tierToken: null, notes: "", averageItemLevel: itemLevel, tierPieces: 0,
    isGeared: false, lockoutStatus: "clear", raidLockouts: [], lockoutUpdatedAt: null, lootProfile,
    obtainedLootItemIds: [], obtainedLootDifficulties: {}, seasonProgress: {}
  };
}

/**
 * Four accounts, two raids. The current layout stacks both Bloodlust classes
 * (Shaman, Mage) and both P1 cloth wearers in Raid 1.
 */
function stackedLayout(mode) {
  const players = [
    character("a-warrior", "a", "Warrior", "tank", 2),
    character("a-druid", "a", "Druid", "tank", 2),
    character("b-priest", "b", "Priest", "healer", 2),
    character("b-paladin", "b", "Paladin", "healer", 2),
    character("c-mage", "c", "Mage", "caster", 1),
    character("c-rogue", "c", "Rogue", "melee", 3),
    character("d-shaman", "d", "Shaman", "caster", 1),
    character("d-warlock", "d", "Warlock", "caster", 1)
  ];
  return {
    schemaVersion: 6,
    version: 1,
    accounts: ["a", "b", "c", "d"].map((id) => ({ id, nickname: id, server: "" })),
    players,
    boards: [{ id: "board", name: "Builder", kind: "raid", locked: false, optimizationMode: mode, saveFilters: [], lootTargetBossIds: [], lootTargetItemIds: [] }],
    raids: [
      { id: "r1", name: "Raid 1", tier: "board", tanks: ["a-warrior"], healers: ["b-priest"], damagers: ["c-mage", "d-shaman"] },
      { id: "r2", name: "Raid 2", tier: "board", tanks: ["a-druid"], healers: ["b-paladin"], damagers: ["c-rogue", "d-warlock"] }
    ],
    bench: [],
    rosterOrder: players.map((player) => player.id),
    boardVersions: { board: 1 },
    rosterVersion: 1
  };
}

function idsOf(raid) {
  return [...raid.tanks, ...raid.healers, ...raid.damagers];
}

test("scratch builder keeps accounts, roles and attendance while spreading Bloodlust", async () => {
  const highs = await highsLoader();
  const layout = stackedLayout("heroic-split");
  const result = builder.solveRaidAssembly(highs, layout, "board", { lootPriorityLimit: 1, catalog, timeLimitSeconds: 10 });
  assert.equal(result.status, "Optimal");
  const playersById = new Map(layout.players.map((player) => [player.id, player]));
  const used = result.raids.flatMap(idsOf);
  assert.equal(new Set(used).size, used.length, "every character is used at most once");
  for (const raid of result.raids) {
    const accounts = idsOf(raid).map((id) => playersById.get(id).accountId);
    assert.equal(new Set(accounts).size, accounts.length, "one character per account per raid");
    assert.equal(accounts.length, 4, "every account attends every raid");
    assert.equal(raid.tanks.length, 1);
    assert.equal(raid.healers.length, 1);
    const lust = idsOf(raid).filter((id) => ["Shaman", "Mage"].includes(playersById.get(id).class));
    assert.equal(lust.length, 1, `${raid.name} has exactly one Bloodlust`);
  }
  for (const raid of result.raids) {
    for (const id of raid.tanks) assert.equal(playersById.get(id).lootProfile, "tank");
    for (const id of raid.healers) assert.equal(playersById.get(id).lootProfile, "healer");
  }
});

test("scratch builder fills an empty board from the roster without reusing same-difficulty lockouts", async () => {
  const highs = await highsLoader();
  const base = stackedLayout("heroic-split");
  const emptyRaids = [
    { id: "n1", name: "Raid 1", tier: "new", tanks: [], healers: [], damagers: [] },
    { id: "n2", name: "Raid 2", tier: "new", tanks: [], healers: [], damagers: [] }
  ];
  const withBoard = (otherMode) => ({
    ...base,
    boards: [
      { ...base.boards[0], optimizationMode: otherMode },
      { id: "new", name: "New", kind: "raid", locked: false, optimizationMode: "heroic-split", saveFilters: [], lootTargetBossIds: [], lootTargetItemIds: [] }
    ],
    raids: [...base.raids, ...emptyRaids],
    boardVersions: { board: 1, new: 1 }
  });

  // The other board is Mythic: separate lockout, so the whole roster is available.
  const open = builder.solveRaidAssembly(highs, withBoard("mythic-progression"), "new", { lootPriorityLimit: 1, catalog, timeLimitSeconds: 10 });
  assert.equal(open.status, "Optimal");
  const placed = open.raids.flatMap(idsOf);
  assert.equal(placed.length, 8, "every character of every account is placed");
  const playersById = new Map(base.players.map((player) => [player.id, player]));
  for (const raid of open.raids) {
    const accounts = idsOf(raid).map((id) => playersById.get(id).accountId);
    assert.equal(new Set(accounts).size, 4, "each raid has one character of each account");
    assert.equal(raid.tanks.length, 1);
    assert.equal(raid.healers.length, 1);
  }

  // The other board is Heroic too: its characters are locked this week.
  const blocked = withBoard("heroic-split");
  blocked.raids = blocked.raids.map((raid) => raid.id === "r1" ? raid : raid.tier === "board" ? { ...raid, tanks: [], healers: [], damagers: [] } : raid);
  const result = builder.solveRaidAssembly(highs, blocked, "new", { lootPriorityLimit: 1, catalog, timeLimitSeconds: 10 });
  const used = new Set(result.raids.flatMap(idsOf));
  for (const id of ["a-warrior", "b-priest", "c-mage", "d-shaman"]) assert.ok(!used.has(id), `${id} stays on the other Heroic board`);
  assert.deepEqual([...used].sort(), ["a-druid", "b-paladin", "c-rogue", "d-warlock"]);
});

test("scratch builder is loot-first on Heroic and composition-first on Mythic", () => {
  const heroic = builder.buildRaidAssemblyModel(stackedLayout("heroic-split"), "board", { lootPriorityLimit: 1, catalog });
  const mythic = builder.buildRaidAssemblyModel(stackedLayout("mythic-progression"), "board", { lootPriorityLimit: 1, catalog });
  const lootCoefficient = (lp) => {
    const match = lp.match(/\+ ([0-9.]+) z_0_0_\d+/);
    return match ? Number(match[1]) : 0;
  };
  assert.equal(heroic.mode, "heroic-split");
  assert.equal(mythic.mode, "mythic-progression");
  assert.ok(lootCoefficient(heroic.lp) > 0, "heroic model values loot");
  assert.ok(lootCoefficient(mythic.lp) < lootCoefficient(heroic.lp) / 50, "mythic loot is only a tiebreak");
  assert.match(mythic.lp, /e_2_0/, "mythic adds Demonic Gateway coverage");
});

const coverage = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "raidEffectCoverage.ts"));
const summary = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "optimizationSummary.ts"));

test("raid header coverage requires Gateway only on Mythic and lists providers", () => {
  const players = [character("s", "a", "Shaman", "caster", 1), character("p", "b", "Priest", "healer", 1)];
  const heroic = coverage.getRaidEffectCoverage(players, "heroic-split");
  const mythic = coverage.getRaidEffectCoverage(players, "mythic-progression");
  assert.ok(!heroic.some((item) => item.effect === "Demonic Gateway"));
  assert.ok(mythic.find((item) => item.effect === "Demonic Gateway").required);
  assert.deepEqual(heroic.find((item) => item.effect === "Bloodlust").providers.map((player) => player.id), ["s"]);
  assert.equal(heroic.find((item) => item.effect === "Combat Resurrection").providers.length, 0);
  assert.equal(heroic.find((item) => item.effect === "Skyfury").required, false, "Skyfury is optional on Heroic");
});

test("optimization summary explains the variant in plain words for the board mode", () => {
  const diagnostics = (gaps, lust, useful) => ({
    viability: { raidsWithoutBloodlust: lust, raidsWithoutCombatRes: 0, raidsWithoutDemonicGateway: 0, avoidableUtilityGaps: lust, duplicateTanks: 0, duplicateHealers: 1, avoidableMainHealerGaps: 0 },
    composition: { missingBuffCoverage: 0 },
    priorities: [{ priority: 1, activeForLoot: true, itemPrimaryBisGaps: gaps }, { priority: 2, activeForLoot: false, itemPrimaryBisGaps: 9 }],
    itemLoot: { mode: "heroic-split", expectedUsefulLoot: useful, expectedDrops: 40, savedBossKills: 2 }
  });
  const report = {
    lootPriorityLimit: 1,
    optimizationBefore: diagnostics(4, 1, 10),
    optimizationAfter: diagnostics(0, 0, 14),
    moves: [{ playerId: "x", playerName: "X", accountName: "A", from: "Raid 1 / Танки", to: "Raid 2 / Бойцы" }],
    changedPlayers: 1,
    changedAccounts: 1
  };
  const lines = summary.buildOptimizationSummary(report);
  const text = lines.map((line) => `${line.tone}:${line.text}`).join("\n");
  assert.match(text, /good:Bloodlust и боевое воскрешение есть в каждом рейде/);
  assert.match(text, /good:BiS-цели первой волны \(P1\) разнесены/);
  assert.match(text, /10 → 14 из 40/);
  assert.match(text, /bad:Сейвы этой недели: 2/);
  assert.match(text, /у 1 аккаунта/);
  assert.ok(summary.roleChanged(report.moves[0]));
  assert.equal(summary.changeCountText(report), "1 перестановка");

  const filled = {
    ...report,
    moves: [{ playerId: "y", playerName: "Y", accountName: "B", from: "Ростер", to: "Raid 1 / Лекари", kind: "added" }],
    changedPlayers: 113,
    changedAccounts: 29,
    addedPlayers: 113,
    removedPlayers: 0
  };
  assert.match(summary.buildOptimizationSummary(filled).map((line) => line.text).join("\n"), /Из ростера в рейды: 113 у 29 аккаунтов/);
  assert.equal(summary.changeCountText(filled), "113 из ростера");
  assert.ok(!summary.roleChanged(filled.moves[0]), "adding from the roster is not a role change");
  assert.match(summary.goalTextFor("mythic-progression", 1), /убивать боссов/);
  assert.match(summary.goalTextFor("heroic-split", 2), /одеть первую волну \(P1–P2\)/);
});
