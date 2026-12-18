const test = require("node:test");
const assert = require("node:assert/strict");

const { normalizeSeasonLootCatalog } = require("../.server-dist/shared/lootCatalog.js");
const {
  MIDNIGHT_SEASON_LOOT_CATALOG,
  MIDNIGHT_WOWHEAD_TRINKET_TIERS
} = require("../.server-dist/shared/midnightLootCatalog.js");
const {
  MIDNIGHT_SEASON_2_LOOT_CATALOG,
  MIDNIGHT_SEASON_2_READINESS,
  MIDNIGHT_SEASON_2_TIER_ITEM_IDS
} = require("../.server-dist/shared/midnightSeason2PtrLootCatalog.js");
const {
  MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS,
  MIDNIGHT_SEASON_2_LOOT_SOURCE_META
} = require("../.server-dist/shared/midnightSeason2LootSource.generated.js");
const {
  MIDNIGHT_SEASON_2_BIS_SOURCE_META,
  MIDNIGHT_SEASON_2_WOWHEAD_TRINKET_TIERS
} = require("../.server-dist/shared/midnightSeason2BisSource.generated.js");

function catalog() {
  return {
    id: "next-season",
    version: "2026.1",
    name: "Next Season",
    season: "Midnight S2",
    tierItemIds: [90001, 90002, 90002, -1, "bad"],
    bosses: [{
      id: "boss-one",
      instance: "New Raid",
      name: "Boss One",
      itemLevel: { Normal: 300, Heroic: 313, Mythic: 326 },
      items: [{ id: "trinket-one", wowItemId: 12345, iconUrl: "https://example.test/trinket.jpg", name: "BiS Trinket", kind: "trinket", slot: "trinket", profiles: ["caster"], profileWeights: { caster: 1.25, ranged: 0.75, invalid: 99 }, primaryStats: ["Intellect", "invalid"], eligibleSpecializations: ["Frost"], dropsPerKill: 1 }]
    }],
    bisRules: [{ id: "mage-trinket", itemId: "trinket-one", rank: 1, classes: ["Mage"], specializations: ["Frost"] }]
  };
}

test("season loot catalog normalizes stable ids, WoW item ids and BiS rules", () => {
  const normalized = normalizeSeasonLootCatalog(catalog());
  assert.ok(normalized);
  assert.equal(normalized.schemaVersion, 1);
  assert.equal(normalized.bosses[0].items[0].wowItemId, 12345);
  assert.equal(normalized.bosses[0].items[0].iconUrl, "https://example.test/trinket.jpg");
  assert.deepEqual(normalized.bosses[0].items[0].eligibleSpecializations, ["Frost"]);
  assert.deepEqual(normalized.bosses[0].items[0].profileWeights, { caster: 1.25, ranged: 0.75 });
  assert.deepEqual(normalized.bosses[0].items[0].primaryStats, ["Intellect"]);
  assert.equal(normalized.bosses[0].items[0].dropsPerKill, 1);
  assert.deepEqual(normalized.tierItemIds, [90001, 90002]);
  assert.deepEqual(normalized.bisRules[0].classes, ["Mage"]);
});

test("season loot catalog drops unsafe item icon urls", () => {
  const unsafe = catalog();
  unsafe.bosses[0].items[0].iconUrl = "javascript:alert(1)";
  const normalized = normalizeSeasonLootCatalog(unsafe);
  assert.ok(normalized);
  assert.equal(normalized.bosses[0].items[0].iconUrl, undefined);
});

test("season loot catalog rejects duplicate items and dangling BiS rules", () => {
  const duplicate = catalog();
  duplicate.bosses[0].items.push({ ...duplicate.bosses[0].items[0] });
  assert.equal(normalizeSeasonLootCatalog(duplicate), null);
  const dangling = catalog();
  dangling.bisRules[0].itemId = "missing";
  assert.equal(normalizeSeasonLootCatalog(dangling), null);
});

test("every real Midnight loot row has a Wowhead item id", () => {
  const items = MIDNIGHT_SEASON_LOOT_CATALOG.bosses.flatMap((boss) => boss.items);
  const realItems = items.filter((item) => item.kind !== "tier");
  assert.equal(realItems.length, 104);
  assert.deepEqual(realItems.filter((item) => !item.wowItemId), []);
});

test("Midnight Season 2 live catalog contains imported raid loot, tier sets and both instances", () => {
  const normalized = normalizeSeasonLootCatalog(MIDNIGHT_SEASON_2_LOOT_CATALOG);
  assert.ok(normalized);
  const items = normalized.bosses.flatMap((boss) => boss.items);
  const instances = new Set(normalized.bosses.map((boss) => boss.instance));
  const nymrissa = normalized.bosses.find((boss) => boss.name === "Nymrissa Wavecaller");
  assert.equal(normalized.id, "midnight-s2");
  assert.equal(normalized.bosses.length, 10);
  assert.equal(items.length, 123);
  assert.deepEqual(instances, new Set(["The Venomous Abyss", "The Tidebound Grotto"]));
  assert.ok(nymrissa);
  assert.equal(nymrissa.items.length, 13);
  assert.equal(nymrissa.items.some((item) => item.kind === "tier"), false);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  assert.deepEqual(items.filter((item) => !item.wowItemId), []);
  assert.equal(normalized.bisRules.length, MIDNIGHT_SEASON_2_BIS_SOURCE_META.ruleCount);
  assert.deepEqual(normalized.tierItemIds, [...MIDNIGHT_SEASON_2_TIER_ITEM_IDS]);
  assert.equal(normalized.tierItemIds.length, 65);
  assert.equal(new Set(normalized.tierItemIds).size, 65);
  assert.equal(MIDNIGHT_SEASON_2_READINESS.status, "live");
  assert.equal(MIDNIGHT_SEASON_2_READINESS.upstreamRaidItems, 89);
  assert.equal(MIDNIGHT_SEASON_2_READINESS.bisGuideCount, 40);
  assert.deepEqual(MIDNIGHT_SEASON_2_READINESS.missing, []);
  assert.equal(nymrissa.items.some((item) => item.name === "Bubblefin Splash Guard"), true);
  assert.equal(items.some((item) => item.name === "Awoken Dreadfang Cuirass"), true);
  assert.equal(items.find((item) => item.name === "Slumbering Coil Curio").dropsPerKill, 1);
  assert.deepEqual(items.find((item) => item.name === "Zul'jin's Guillotine Technique").profileWeights, {
    melee: 1.5,
    ranged: 0.35
  });
  const bardiche = items.find((item) => item.name === "Abyssal Broodfiend's Bardiche");
  assert.deepEqual(bardiche.primaryStats, ["Agility"]);
  assert.deepEqual(bardiche.profiles, ["tank", "melee"]);
  assert.deepEqual(bardiche.eligibleClasses, ["Druid", "Hunter", "Monk"]);
});

test("Midnight Season 2 source snapshot is fully represented with icons and trash loot", () => {
  const catalogItems = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses.flatMap((boss) => boss.items);
  const catalogByWowId = new Map(catalogItems.map((item) => [item.wowItemId, item]));
  const trash = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses.find((boss) => boss.name === "Trash Drop");

  assert.equal(MIDNIGHT_SEASON_2_LOOT_SOURCE_META.raidItemCount, 89);
  assert.equal(MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS.length, 89);
  assert.ok(MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS.every((item) => catalogByWowId.has(item.id)));
  assert.ok(MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS.every((item) => catalogByWowId.get(item.id).iconUrl));
  assert.ok(trash);
  assert.equal(trash.items.length, 9);

  const healerTrinket = catalogByWowId.get(270162);
  assert.deepEqual(healerTrinket.profiles, ["healer"]);
  assert.ok(healerTrinket.eligibleSpecializations.includes("Mistweaver"));
  const tankTrinket = catalogByWowId.get(270174);
  assert.deepEqual(tankTrinket.profiles, ["tank"]);
  assert.ok(tankTrinket.eligibleSpecializations.includes("Vengeance"));
});

test("Midnight test BiS rules cover every Wowhead specialization and target catalog trinkets", () => {
  const items = MIDNIGHT_SEASON_LOOT_CATALOG.bosses.flatMap((boss) => boss.items);
  const trinketIds = new Set(items.filter((item) => item.kind === "trinket").map((item) => item.id));
  const coveredSpecs = new Set(MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.map((rule) =>
    `${rule.classes[0]}:${rule.specializations[0]}`
  ));
  const expectedSpecs = new Set(MIDNIGHT_WOWHEAD_TRINKET_TIERS.map((entry) =>
    `${entry.className}:${entry.specialization}`
  ));
  const uniqueRuleIds = new Set(MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.map((rule) => rule.id));

  assert.equal(expectedSpecs.size, 40);
  assert.deepEqual(coveredSpecs, expectedSpecs);
  assert.equal(uniqueRuleIds.size, MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.length);
  assert.ok(MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.every((rule) => trinketIds.has(rule.itemId)));
  assert.ok(MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.every((rule) => rule.rank === 1 || rule.rank === 2));

  const marksmanshipRules = MIDNIGHT_SEASON_LOOT_CATALOG.bisRules.filter((rule) =>
    rule.classes[0] === "Hunter" && rule.specializations[0] === "Marksmanship"
  );
  assert.equal(marksmanshipRules.find((rule) => rule.itemId === "beloren-umbral-plume").rank, 1);
  assert.equal(marksmanshipRules.find((rule) => rule.itemId === "beloren-plume").rank, 2);
});

test("Midnight Season 2 Wowhead BiS rules cover full raid gear for every specialization", () => {
  const items = MIDNIGHT_SEASON_2_LOOT_CATALOG.bosses.flatMap((boss) => boss.items);
  const itemIds = new Set(items.map((item) => item.id));
  const itemByWowId = new Map(items.map((item) => [item.wowItemId, item]));
  const coveredSpecs = new Set(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.map((rule) =>
    `${rule.classes[0]}:${rule.specializations[0]}`
  ));
  const expectedSpecs = new Set(MIDNIGHT_SEASON_2_WOWHEAD_TRINKET_TIERS.map((entry) =>
    `${entry.className}:${entry.specialization}`
  ));
  const uniqueRuleIds = new Set(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.map((rule) => rule.id));

  assert.equal(MIDNIGHT_SEASON_2_BIS_SOURCE_META.guideCount, 40);
  assert.equal(expectedSpecs.size, 40);
  assert.deepEqual(coveredSpecs, expectedSpecs);
  assert.equal(uniqueRuleIds.size, MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.length);
  assert.equal(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.length, MIDNIGHT_SEASON_2_BIS_SOURCE_META.ruleCount);
  assert.ok(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.every((rule) => itemIds.has(rule.itemId)));
  assert.ok(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.every((rule) => rule.rank === 1 || rule.rank === 2));
  assert.ok(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.some((rule) =>
    items.find((item) => item.id === rule.itemId)?.kind === "weapon"
  ));
  assert.ok(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.some((rule) =>
    items.find((item) => item.id === rule.itemId)?.kind === "armor"
  ));
  assert.ok(MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.some((rule) =>
    items.find((item) => item.id === rule.itemId)?.kind === "accessory"
  ));

  const bloodRules = MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.filter((rule) =>
    rule.classes[0] === "Death Knight" && rule.specializations[0] === "Blood"
  );
  assert.equal(bloodRules.find((rule) => rule.itemId === itemByWowId.get(270175).id).rank, 1);
  assert.equal(bloodRules.find((rule) => rule.itemId === itemByWowId.get(270165).id).rank, 2);
  const marksmanRules = MIDNIGHT_SEASON_2_LOOT_CATALOG.bisRules.filter((rule) =>
    rule.classes[0] === "Hunter" && rule.specializations[0] === "Marksmanship"
  );
  assert.equal(marksmanRules.find((rule) => rule.itemId === itemByWowId.get(268207).id).rank, 1);
  assert.equal(marksmanRules.some((rule) => rule.itemId === itemByWowId.get(268215).id), false);

  const tankSpecs = new Set([
    "Death Knight:Blood",
    "Demon Hunter:Vengeance",
    "Druid:Guardian",
    "Monk:Brewmaster",
    "Paladin:Protection",
    "Warrior:Protection"
  ]);
  assert.ok([...tankSpecs].every((spec) => coveredSpecs.has(spec)));
});
