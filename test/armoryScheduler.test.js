const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS,
  DEFAULT_ARMORY_REFRESH_INTERVAL_MS,
  DEFAULT_PROFILE_REFRESH_TTL_MS,
  applyArmoryResults,
  createArmoryScheduler,
  selectPlayersForRefresh
} = require("../server/armoryScheduler");
const { buildArmoryPlayerUpdates, parseArmoryResponse } = require("../.server-dist/shared/armory.js");

function player(overrides = {}) {
  return {
    id: "player-1",
    accountId: "account-1",
    name: "Tester",
    realm: "Silvermoon",
    class: "Shaman",
    color: "#0070DE",
    tierToken: "V1",
    notes: "",
    averageItemLevel: null,
    maximumItemLevel: null,
    tierPieces: null,
    characterLevel: null,
    guildName: null,
    lastLoginAt: null,
    armoryUpdatedAt: null,
    profileUpdatedAt: null,
    isGeared: false,
    lockoutStatus: "clear",
    raidLockouts: [],
    lockoutUpdatedAt: null,
    lootProfile: "unassigned",
    specialization: null,
    lootProfileLocked: false,
    ...overrides
  };
}

function layout(players = [player()]) {
  return {
    schemaVersion: 8,
    version: 1,
    accounts: [{ id: "account-1", nickname: "Tester", server: "" }],
    players,
    boards: [],
    raids: [],
    bench: players.map((entry) => entry.id),
    rosterOrder: players.map((entry) => entry.id),
    boardVersions: {},
    rosterVersion: 1
  };
}

function armoryResponse() {
  return {
    equipped_item_level: 710,
    equipped_items: [{
      slot: { type: "HEAD" },
      name: "Tier Helm",
      level: { value: 710 },
      item: { id: 123 },
      quality: { type: "EPIC" },
      icon_url: "https://example.test/helm.jpg",
      context: "raid-heroic",
      bonus_list: [1001, 1002],
      name_description: { display_string: "Hero 6/6" },
      stats: [{
        type: { type: "HASTE_RATING", name: "Haste" },
        value: 120,
        display: { display_string: "+120 Haste" }
      }],
      enchantments: [{
        display_string: "Enchanted: Empowered Hex |A:Professions-ChatIcon-Quality-12-Tier2:20:20|a"
      }],
      sockets: [
        { item: { id: 456 }, display_string: "+16 Mastery" },
        { socket_type: { type: "PRISMATIC", name: "Prismatic Socket" } }
      ],
      set: { display_string: "Midnight Tier (2/5)" }
    }],
    equipped_item_sets: [{
      name: "Midnight Tier",
      items: [
        { is_equipped: true },
        { is_equipped: true },
        { is_equipped: false },
        { is_equipped: false },
        { is_equipped: false }
      ],
      effects: [
        { required_count: 2, is_active: true, display_string: "2-piece bonus" },
        { required_count: 4, is_active: false, display_string: "4-piece bonus" }
      ]
    }],
    profile_average_item_level: 714,
    character_level: 90,
    guild_name: "Progress",
    last_login_at: 300,
    armory_updated_at: 400,
    profile_updated_at: 400,
    character_class: "Shaman",
    active_specialization: "Restoration",
    active_specialization_role: "HEALER",
    lockout_status: "partial",
    raid_lockouts: [{
      instance: "The Voidspire",
      difficulty: "Mythic",
      killed: 2,
      total: 8,
      bosses: ["First", "Second"],
      lastKillAt: 100
    }],
    lockout_updated_at: 200,
    mythic_plus_profile: {
      periodId: 1075,
      rating: 2500.4,
      runs: [{
        dungeonId: 42,
        dungeon: "Windrunner Spire",
        keystoneLevel: 10,
        completedAt: 500,
        durationMs: 1_800_000,
        timed: true,
        rating: 200.5,
        mapRating: 300.5,
        affixes: [{ id: 9, name: "Tyrannical" }]
      }],
      updatedAt: 400
    }
  };
}

test("server Armory interval defaults to 30 minutes", () => {
  assert.equal(DEFAULT_ARMORY_REFRESH_INTERVAL_MS, 30 * 60 * 1000);
});

test("shared Armory parser and updates preserve a manually locked loot profile", () => {
  const parsed = parseArmoryResponse(armoryResponse());
  assert.equal(parsed.averageItemLevel, 710);
  assert.equal(parsed.tierPieces, 2);
  assert.equal(parsed.items[0].itemId, 123);
  assert.deepEqual(parsed.items[0].enchantments, ["Empowered Hex"]);
  assert.deepEqual(parsed.items[0].sockets, ["+16 Mastery"]);
  assert.deepEqual(parsed.items[0].emptySockets, ["Prismatic Socket"]);
  assert.deepEqual(parsed.items[0].bonusList, [1001, 1002]);
  assert.equal(parsed.items[0].upgradeLabel, "Hero 6/6");
  assert.equal(parsed.items[0].stats[0].display, "+120 Haste");
  assert.equal(parsed.items[0].setName, "Midnight Tier (2/5)");
  assert.equal(parsed.maximumItemLevel, 714);
  assert.equal(parsed.characterLevel, 90);
  assert.equal(parsed.guildName, "Progress");
  assert.equal(parsed.setBonuses[0].effects[1].active, false);
  assert.equal(parsed.mythicPlusProfile.runs[0].keystoneLevel, 10);

  const updates = buildArmoryPlayerUpdates(
    player({ lootProfile: "caster", lootProfileLocked: true }),
    armoryResponse()
  );
  assert.equal(updates.specialization, "Restoration");
  assert.equal(updates.lootProfile, undefined);
  assert.equal(updates.tierPieces, 2);
  assert.equal(updates.maximumItemLevel, 714);
  assert.equal(updates.armoryUpdatedAt, 400);
  assert.equal(updates.mythicPlusProfile.rating, 2500.4);
});

test("scheduler refreshes assigned characters often and inactive alts twice per day", () => {
  const now = 1_000_000_000;
  const active = player({
    id: "active",
    armoryUpdatedAt: now - DEFAULT_ARMORY_REFRESH_INTERVAL_MS - 1
  });
  const freshInactive = player({
    id: "fresh-inactive",
    armoryUpdatedAt: now - 60 * 60 * 1000
  });
  const staleInactive = player({
    id: "stale-inactive",
    armoryUpdatedAt: now - DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS - 1
  });
  const state = layout([active, freshInactive, staleInactive]);
  state.raids = [{
    id: "raid-1",
    name: "Raid 1",
    tier: "board-1",
    tanks: ["active"],
    damagers: [],
    healers: []
  }];
  assert.deepEqual(
    selectPlayersForRefresh(
      state,
      now,
      DEFAULT_ARMORY_REFRESH_INTERVAL_MS,
      DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS
    ).map((entry) => entry.id),
    ["active", "stale-inactive"]
  );
});

test("scheduler skips the stable profile endpoint until its daily TTL expires", async () => {
  const currentTime = 2_000_000_000;
  let requestOptions = null;
  const target = player({
    armoryUpdatedAt: null,
    profileUpdatedAt: currentTime - DEFAULT_PROFILE_REFRESH_TTL_MS + 1
  });
  const scheduler = createArmoryScheduler({
    getConfig: () => ({ clientId: "id", clientSecret: "secret", region: "eu" }),
    getLayout: () => layout([target]),
    blizzardService: {
      getCharacterEquipment: async (_config, _realm, _name, options) => {
        requestOptions = options;
        return { status: 200, data: armoryResponse() };
      }
    },
    applyResults: async (results) => ({ updated: results.length }),
    requestDelayMs: 0,
    now: () => currentTime,
    logger: {}
  });
  await scheduler.refreshNow();
  assert.deepEqual(requestOptions, { includeProfile: false });
});

test("Armory results are applied in one write and broadcast as domain operations", async () => {
  let stored = layout();
  let writes = 0;
  const emitted = [];
  const repository = {
    readLayout: () => stored,
    writeLayout: (next) => {
      writes += 1;
      stored = next;
    }
  };
  const result = await applyArmoryResults({
    repository,
    runWithWriteLock: (work) => work(),
    emitOperation: (operation) => emitted.push(operation),
    results: [{ playerId: "player-1", data: armoryResponse() }]
  });

  assert.equal(result.updated, 1);
  assert.equal(writes, 1);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].type, "UPDATE_PLAYER");
  assert.equal(emitted[0].layoutVersion, 2);
  assert.equal(stored.players[0].averageItemLevel, 710);
  assert.equal(stored.players[0].lootProfile, "healer");
  assert.equal(stored.players[0].lockoutStatus, "partial");
  assert.equal(stored.players[0].mythicPlusProfile.runs.length, 1);
});

test("scheduler skips missing credentials and coalesces overlapping runs", async () => {
  let requests = 0;
  let releaseRequest;
  const pendingRequest = new Promise((resolve) => {
    releaseRequest = resolve;
  });
  const appliedBatches = [];
  const scheduler = createArmoryScheduler({
    getConfig: () => ({ clientId: "id", clientSecret: "secret", region: "eu" }),
    getLayout: () => layout(),
    blizzardService: {
      getCharacterEquipment: async () => {
        requests += 1;
        await pendingRequest;
        return { status: 200, data: armoryResponse() };
      }
    },
    applyResults: async (results) => {
      appliedBatches.push(results);
      return { updated: results.length };
    },
    requestDelayMs: 0,
    logger: {}
  });
  const first = scheduler.refreshNow();
  const second = scheduler.refreshNow();
  releaseRequest();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(requests, 1);
  assert.equal(appliedBatches.length, 1);
  assert.deepEqual(secondResult, firstResult);

  const skipped = createArmoryScheduler({
    getConfig: () => null,
    getLayout: () => layout(),
    blizzardService: {},
    applyResults: async () => ({ updated: 0 }),
    logger: {}
  });
  assert.equal((await skipped.refreshNow()).reason, "not-configured");
});
