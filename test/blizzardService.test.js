const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  BlizzardService,
  getLastWeeklyResetAt,
  normalizeCharacterName,
  normalizeRealm,
  normalizeRegion,
  summarizeMythicPlusProfile,
  summarizeRaidLockouts
} = require("../server/blizzardService");

test("Blizzard identifiers are normalized on the server", () => {
  assert.equal(normalizeRealm(" Twisitng Nether "), "twisting-nether");
  assert.equal(normalizeRealm(" Twisting\u2011Nether "), "twisting-nether");
  assert.equal(normalizeRealm("Quel'Thalas"), "quelthalas");
  for (const realm of ["howling-fjord", "Howlingfjord", "Howling Fjord", "Ревущий фьорд", "ревущий-фьорд", "РевущийФьорд", " Ревущий_фьорд "]) {
    assert.equal(normalizeRealm(realm), "howling-fjord");
  }
  assert.equal(normalizeCharacterName(" Test Name "), "test-name");
  assert.equal(normalizeCharacterName("La\u0308merok"), "lämerok");
  assert.equal(normalizeRegion("invalid"), "eu");
});

test("Russian and unhyphenated Howling Fjord aliases use the canonical realm on every character endpoint", async () => {
  const requests = [];
  const service = new BlizzardService(async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    requests.push(new URL(url).pathname);
    return new Response(JSON.stringify({ equipped_items: [], expansions: [] }), { status: 200 });
  });
  for (const realm of ["howlingfjord", "Ревущий фьорд"]) {
    const response = await service.getCharacterEquipment(
      { clientId: "id", clientSecret: "secret", region: "eu" }, realm, "Аречка"
    );
    assert.equal(response.status, 200);
  }
  assert.equal(requests.length, 8);
  assert.ok(requests.every((pathname) => pathname.startsWith("/profile/wow/character/howling-fjord/")));
});

test("Blizzard OAuth token is reused until expiry", async () => {
  let authRequests = 0;
  let itemMediaRequests = 0;
  const fakeFetch = async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      authRequests += 1;
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/equipment?")) {
      return new Response(JSON.stringify({
        equipped_items: [{ item: { id: 123 }, slot: { type: "HEAD" }, name: "Helm" }]
      }), { status: 200 });
    }
    if (url.includes("/data/wow/media/item/123?")) {
      itemMediaRequests += 1;
      return new Response(JSON.stringify({ assets: [{ key: "icon", value: "https://example.test/helm.jpg" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ character_class: { name: "Mage" } }), { status: 200 });
  };
  const service = new BlizzardService(fakeFetch);
  const config = { clientId: "id", clientSecret: "secret", region: "eu" };
  const first = await service.getCharacterEquipment(config, "Realm", "Name");
  const second = await service.getCharacterEquipment(config, "Realm", "Name");
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.data.character_class, "Mage");
  assert.equal(first.data.equipped_items[0].icon_url, "https://example.test/helm.jpg");
  assert.equal(second.data.equipped_items[0].icon_url, "https://example.test/helm.jpg");
  assert.equal(authRequests, 1);
  assert.equal(itemMediaRequests, 1);
});

test("item media cache survives a server restart", async (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-armory-media-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const cacheFile = path.join(dataDir, "item-media.json");
  let itemMediaRequests = 0;
  const fakeFetch = async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/equipment?")) {
      return new Response(JSON.stringify({
        equipped_items: [{ item: { id: 123 }, slot: { type: "HEAD" }, name: "Helm" }]
      }), { status: 200 });
    }
    if (url.includes("/data/wow/media/item/123?")) {
      itemMediaRequests += 1;
      return new Response(JSON.stringify({
        assets: [{ key: "icon", value: "https://example.test/helm.jpg" }]
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ expansions: [] }), { status: 200 });
  };

  const firstService = new BlizzardService(fakeFetch, { itemIconCacheFile: cacheFile });
  await firstService.getCharacterEquipment(
    { clientId: "id", clientSecret: "secret", region: "eu" },
    "Realm",
    "Name"
  );
  const secondService = new BlizzardService(fakeFetch, { itemIconCacheFile: cacheFile });
  const result = await secondService.getCharacterEquipment(
    { clientId: "id", clientSecret: "secret", region: "eu" },
    "Realm",
    "Name"
  );

  assert.equal(itemMediaRequests, 1);
  assert.equal(result.data.equipped_items[0].icon_url, "https://example.test/helm.jpg");
});

test("Blizzard proxy rejects realm and name slugs that escape the character path", async () => {
  const requestedUrls = [];
  const fakeFetch = async (url) => {
    requestedUrls.push(url);
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    return new Response(JSON.stringify({ equipped_items: [], expansions: [] }), { status: 200 });
  };
  const service = new BlizzardService(fakeFetch);
  const config = { clientId: "id", clientSecret: "secret", region: "eu" };
  for (const [realm, name] of [
    ["../../data/wow/token", "index"],
    ["..", "name"],
    ["realm", "name?namespace=static-eu"],
    ["realm", "a#b"],
    ["realm", "%2e%2e"]
  ]) {
    const result = await service.getCharacterEquipment(config, realm, name);
    assert.equal(result.status, 400, `${realm}/${name} must be rejected`);
  }
  assert.deepEqual(requestedUrls, []);

  const ok = await service.getCharacterEquipment(config, "Гордунни", "Тест");
  assert.equal(ok.status, 200);
  assert.ok(requestedUrls.some((url) => new URL(url).pathname.startsWith("/profile/wow/character/")));
  assert.ok(requestedUrls.every((url) => !new URL(url).pathname.includes("/data/wow/token")));
});

test("Blizzard profile enrichment returns active specialization and its role", async () => {
  const fakeFetch = async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/equipment?")) {
      return new Response(JSON.stringify({ equipped_items: [] }), { status: 200 });
    }
    if (url.includes("/data/wow/playable-specialization/262?")) {
      return new Response(JSON.stringify({ role: { type: "DAMAGE", name: "Damage" } }), { status: 200 });
    }
    if (url.includes("/profile/wow/character/realm/name?")) {
      return new Response(JSON.stringify({
        character_class: { id: 7, name: "Shaman" },
        active_spec: { id: 262, name: "Elemental" },
        average_item_level: 712,
        level: 90,
        guild: { name: "Progress" },
        last_login_timestamp: 123456
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ expansions: [] }), { status: 200 });
  };
  const service = new BlizzardService(fakeFetch);
  const result = await service.getCharacterEquipment(
    { clientId: "id", clientSecret: "secret", region: "eu" },
    "Realm",
    "Name"
  );
  assert.equal(result.status, 200);
  assert.equal(result.data.character_class, "Shaman");
  assert.equal(result.data.active_specialization, "Elemental");
  assert.equal(result.data.active_specialization_id, 262);
  assert.equal(result.data.active_specialization_role, "DAMAGE");
  assert.equal(result.data.profile_average_item_level, 712);
  assert.equal(result.data.character_level, 90);
  assert.equal(result.data.guild_name, "Progress");
  assert.equal(result.data.last_login_at, 123456);
  assert.ok(result.data.armory_updated_at > 0);
  assert.ok(result.data.profile_updated_at > 0);
});

test("raid encounters after the EU weekly reset become API lockouts", () => {
  const now = Date.UTC(2026, 6, 12, 12);
  const resetAt = getLastWeeklyResetAt("eu", now);
  assert.equal(new Date(resetAt).toISOString(), "2026-07-08T07:00:00.000Z");
  const result = summarizeRaidLockouts({
    expansions: [{
      instances: [{
          instance: { name: "The Voidspire" },
        modes: [{
          difficulty: { name: "Heroic" },
          progress: {
            total_count: 3,
            encounters: [
              { encounter: { name: "Old" }, last_kill_timestamp: resetAt - 1 },
              { encounter: { name: "First" }, last_kill_timestamp: resetAt + 1000 },
              { encounter: { name: "Second" }, last_kill_timestamp: resetAt + 2000 }
            ]
          }
        }, {
          instance: { name: "Liberation of Undermine" },
          modes: [{
            difficulty: { name: "Mythic" },
            progress: {
              total_count: 8,
              encounters: [{ encounter: { name: "Old expansion" }, last_kill_timestamp: resetAt + 3000 }]
            }
          }]
        }]
      }]
    }]
  }, "eu", now);
  assert.equal(result.lockoutStatus, "partial");
  assert.equal(result.raidLockouts.length, 1);
  assert.deepEqual(result.raidLockouts[0], {
    instance: "The Voidspire",
    difficulty: "Heroic",
    killed: 2,
    total: 3,
    bosses: ["First", "Second"],
    bossDetails: [
      { id: null, name: "Old", killed: false, lastKillAt: resetAt - 1, completedCount: 0 },
      { id: null, name: "First", killed: true, lastKillAt: resetAt + 1000, completedCount: 0 },
      { id: null, name: "Second", killed: true, lastKillAt: resetAt + 2000, completedCount: 0 }
    ],
    lastKillAt: resetAt + 2000
  });
});

test("a full weekly clear is marked locked", () => {
  const now = Date.UTC(2026, 6, 12, 12);
  const resetAt = getLastWeeklyResetAt("eu", now);
  const result = summarizeRaidLockouts({
    expansions: [{ instances: [{
      instance: { name: "The Voidspire" },
      modes: [{ difficulty: { name: "Mythic" }, progress: {
        total_count: 2,
        encounters: [
          { encounter: { name: "First" }, last_kill_timestamp: resetAt + 1 },
          { encounter: { name: "Second" }, last_kill_timestamp: resetAt + 2 }
        ]
      } }]
    }] }]
  }, "eu", now);
  assert.equal(result.lockoutStatus, "locked");
});

test("current Mythic+ best runs are normalized for the character card", () => {
  const result = summarizeMythicPlusProfile({
    current_period: {
      period: { id: 1075 },
      best_runs: [{
        completed_timestamp: 123456,
        duration: 1_845_000,
        keystone_level: 12,
        dungeon: { id: 42, name: "Windrunner Spire" },
        is_completed_within_time: true,
        mythic_rating: { rating: 210.4 },
        map_rating: { rating: 315.8 },
        keystone_affixes: [{ keystone_affix: { id: 9, name: "Tyrannical" } }]
      }]
    },
    current_mythic_rating: { rating: 2_601.7 }
  }, 999);

  assert.deepEqual(result, {
    periodId: 1075,
    rating: 2_601.7,
    runs: [{
      dungeonId: 42,
      dungeon: "Windrunner Spire",
      keystoneLevel: 12,
      completedAt: 123456,
      durationMs: 1_845_000,
      timed: true,
      rating: 210.4,
      mapRating: 315.8,
      affixes: [{ id: 9, name: "Tyrannical" }]
    }],
    updatedAt: 999
  });
});

test("Blizzard requests time out instead of hanging forever", async () => {
  const { BlizzardService } = require("../server/blizzardService");
  const hangingFetch = (_url, init = {}) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal.reason));
  });
  const service = new BlizzardService(hangingFetch, { requestTimeoutMs: 20 });
  const started = Date.now();
  await assert.rejects(
    service.getCharacterEquipment({ clientId: "id", clientSecret: "secret", region: "eu" }, "silvermoon", "tester"),
    /abort|timeout/i
  );
  assert.ok(Date.now() - started < 2000);
});
