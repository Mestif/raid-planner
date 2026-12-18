const test = require("node:test");
const assert = require("node:assert/strict");

const { applyBoardOperation, normalizeLayout } = require("../.server-dist/shared/domain.js");
const { buildArmoryPlayerUpdates } = require("../.server-dist/shared/armory.js");
const { BlizzardService, foreverCharacterSlug, summarizeForeverTalents } = require("../server/blizzardService");
const { createManualArmoryRefreshService } = require("../server/armoryManualRefresh");
const { repairMissingPlayerRealms } = require("../server/rosterRepair");
const { authorizeOperation } = require("../server/auth");

function character(id, accountId, game, extra = {}) {
  return { id, accountId, name: id, realm: game === "forever" ? "" : "silvermoon", class: "Warrior", game, ...extra };
}

function foreverLayout(raidSize = 20) {
  const players = [
    character("retail-a", "a", undefined),
    ...Array.from({ length: 21 }, (_, index) => character(`forever-${index}`, `acc-${index}`, "forever", { surname: "Stone" }))
  ];
  return normalizeLayout({
    accounts: [{ id: "a", nickname: "A" }, ...players.slice(1).map((player) => ({ id: player.accountId, nickname: player.id }))],
    players,
    boards: [
      { id: "retail", name: "Heroic", kind: "raid" },
      { id: "mc", name: "Molten Core", kind: "raid", game: "forever", raidSize }
    ],
    raids: [
      { id: "r1", name: "Raid 1", tier: "retail", tanks: [], damagers: [], healers: [] },
      { id: "f1", name: "Raid 1", tier: "mc", tanks: [], damagers: [], healers: [] }
    ]
  });
}

test("game and Forever raid size are normalized; old data stays Retail", () => {
  const state = foreverLayout(20);
  assert.equal(state.boards.find((board) => board.id === "retail").game, "retail");
  assert.equal(state.boards.find((board) => board.id === "retail").raidSize, undefined);
  assert.equal(state.boards.find((board) => board.id === "mc").raidSize, 20);
  assert.equal(state.players.find((player) => player.id === "retail-a").game, "retail");
  assert.equal(state.players.find((player) => player.id === "forever-0").surname, "Stone");
  const odd = normalizeLayout({ boards: [{ id: "x", name: "X", kind: "raid", game: "forever", raidSize: 25 }] });
  assert.equal(odd.boards[0].raidSize, 40, "unknown sizes fall back to 40");

  const added = applyBoardOperation(state, { type: "ADD_BOARD", name: "ZG", kind: "raid", game: "forever", raidSize: 20, boardId: "zg" });
  assert.equal(added.ok, true);
  assert.deepEqual(
    (({ game, raidSize }) => ({ game, raidSize }))(added.state.boards.find((board) => board.id === "zg")),
    { game: "forever", raidSize: 20 }
  );
});

test("Retail and Forever characters never mix on one board", () => {
  const state = foreverLayout();
  const retailOnForever = applyBoardOperation(state, { type: "MOVE_PLAYER", playerId: "retail-a", fromContainerId: "roster", toContainerId: "f1::damagers" });
  assert.equal(retailOnForever.ok, false);
  assert.match(retailOnForever.error, /another game/);
  const foreverOnRetail = applyBoardOperation(state, { type: "MOVE_PLAYER", playerId: "forever-0", fromContainerId: "roster", toContainerId: "r1::damagers" });
  assert.equal(foreverOnRetail.ok, false);
  const placed = applyBoardOperation(state, { type: "MOVE_PLAYER", playerId: "forever-0", fromContainerId: "roster", toContainerId: "f1::damagers" });
  assert.equal(placed.ok, true);
  const replaced = applyBoardOperation(state, {
    type: "REPLACE_BOARD_RAIDS",
    boardId: "mc",
    raids: [{ id: "f1", name: "Raid 1", tier: "mc", tanks: [], damagers: ["retail-a"], healers: [] }]
  });
  assert.equal(replaced.ok, false, "layout validation rejects a Retail character on a Forever board");
});

test("a 20-player Forever raid is full at 20 characters", () => {
  let state = foreverLayout(20);
  for (let index = 0; index < 20; index += 1) {
    const result = applyBoardOperation(state, { type: "MOVE_PLAYER", playerId: `forever-${index}`, fromContainerId: "roster", toContainerId: "f1::damagers" });
    assert.equal(result.ok, true, `character ${index + 1} fits`);
    state = result.state;
  }
  const overflow = applyBoardOperation(state, { type: "MOVE_PLAYER", playerId: "forever-20", fromContainerId: "roster", toContainerId: "f1::damagers" });
  assert.equal(overflow.ok, false);
  assert.equal(overflow.error, "Raid is full");
});

test("Forever slugs and talent trees map to the shared Armory format", () => {
  assert.equal(foreverCharacterSlug(" Kaelith ", "Duskmere"), "kaelith-duskmere");
  assert.equal(foreverCharacterSlug("Kaelith", ""), "");
  const talents = summarizeForeverTalents({
    specialization_groups: [{ is_active: true, specializations: [
      { specialization_name: "Restoration", spent_points: 31 },
      { specialization_name: "Balance", spent_points: 20 }
    ] }]
  });
  assert.equal(talents.specialization, "Restoration");
  assert.equal(talents.role, "HEALER");
  assert.equal(summarizeForeverTalents({ specialization_groups: [] }), null);
});

test("Forever character lookup uses forever namespaces and restores item levels from static items", async () => {
  const requests = [];
  const service = new BlizzardService(async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    const parsed = new URL(url);
    requests.push(`${parsed.pathname}?${parsed.searchParams.get("namespace")}`);
    if (parsed.pathname === "/profile/wow/character/kaelith-duskmere") {
      return new Response(JSON.stringify({
        name: "Kaelith", surname: "Duskmere", level: 60,
        character_class: { id: 11, name: "Druid" }, guild: { name: "Hellfire Geeks", slug: "hellfire-geeks" },
        ruleset: { name: "Roleplay" }, last_login_timestamp: 1_765_000_000_000
      }), { status: 200 });
    }
    if (parsed.pathname.endsWith("/equipment")) {
      return new Response(JSON.stringify({ equipped_items: [
        { item: { id: 16900 }, slot: { type: "HEAD" }, name: "Stormrage Cover" },
        { item: { id: 16901 }, slot: { type: "LEGS" }, name: "Stormrage Legguards" }
      ] }), { status: 200 });
    }
    if (parsed.pathname.endsWith("/specializations")) {
      return new Response(JSON.stringify({ specialization_groups: [{ is_active: true, specializations: [
        { specialization_name: "Restoration", spent_points: 31 }
      ] }] }), { status: 200 });
    }
    if (parsed.pathname.startsWith("/data/wow/item/")) {
      return new Response(JSON.stringify({ level: parsed.pathname.endsWith("16900") ? 76 : 66 }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  });
  const response = await service.getForeverCharacter({ clientId: "id", clientSecret: "secret", region: "eu" }, "Kaelith", "Duskmere");
  assert.equal(response.status, 200);
  assert.ok(requests.filter((request) => request.startsWith("/profile/")).every((request) => request.endsWith("?profile-forever-eu")));
  assert.ok(requests.filter((request) => request.startsWith("/data/wow/item/")).every((request) => request.endsWith("?static-forever-eu")));

  const updates = buildArmoryPlayerUpdates(
    { id: "p", accountId: "a", name: "Kaelith", class: "", lootProfileLocked: false },
    response.data
  );
  assert.equal(updates.averageItemLevel, 71);
  assert.equal(updates.characterLevel, 60);
  assert.equal(updates.guildName, "Hellfire Geeks");
  assert.equal(updates.class, "Druid");
  assert.equal(updates.specialization, "Restoration");
  assert.equal(updates.lootProfile, "healer");
});

test("Forever guild roster maps class ids and surnames", async () => {
  const service = new BlizzardService(async (url) => {
    if (url.includes("battle.net/oauth/token")) {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), { status: 200 });
    }
    assert.match(url, /\/data\/wow\/guild\/hellfire-geeks\/roster\?namespace=profile-forever-eu/);
    return new Response(JSON.stringify({
      guild: { name: "Hellfire Geeks", slug: "hellfire-geeks", faction: { type: "ALLIANCE" } },
      members: [{ rank: 0, character: { name: "Kaelith", surname: "Duskmere", level: 44, playable_class: { id: 11 } } }]
    }), { status: 200 });
  });
  const roster = await service.getForeverGuildRoster({ clientId: "id", clientSecret: "secret", region: "eu" }, "Hellfire Geeks");
  assert.equal(roster.status, 200);
  assert.deepEqual(roster.data.members, [{ name: "Kaelith", surname: "Duskmere", level: 44, className: "Druid", rank: 0 }]);
  assert.equal(roster.data.guild.faction, "ALLIANCE");
});

test("manual refresh of a Forever character asks by name and surname", async () => {
  const calls = [];
  const state = {
    accounts: [{ id: "a", nickname: "A" }],
    players: [
      { id: "f", accountId: "a", name: "Kaelith", surname: "Duskmere", realm: "", game: "forever" },
      { id: "nosurname", accountId: "a", name: "Nobody", surname: "", realm: "", game: "forever" }
    ]
  };
  const service = createManualArmoryRefreshService({
    getConfig: () => ({ clientId: "id", clientSecret: "secret", region: "eu" }),
    getLayout: () => state,
    getCooldowns: () => ({}),
    setCooldowns: () => {},
    blizzardService: {
      getCharacterEquipment: async () => { throw new Error("retail path must not be used"); },
      getForeverCharacter: async (_config, name, surname) => {
        calls.push(`${name} ${surname}`);
        return { status: 200, data: { equipped_items: [] } };
      }
    },
    applyResults: async () => ({ updated: 1 }),
    canRefreshPlayer: () => true
  });
  const actor = { role: "admin", username: "admin" };
  assert.equal((await service.refresh(actor, "f")).ok, true);
  assert.deepEqual(calls, ["Kaelith Duskmere"]);
  const missing = await service.refresh(actor, "nosurname");
  assert.equal(missing.status, 400);
  assert.match(missing.error, /фамилию/);
});

test("realm repair never gives a Forever character a realm", () => {
  const layout = { players: [
    { id: "retail", accountId: "a", realm: "Silvermoon" },
    { id: "forever", accountId: "a", realm: "", game: "forever", surname: "Stone" }
  ] };
  assert.equal(repairMissingPlayerRealms(layout), 0);
  assert.equal(layout.players[1].realm, "");
});

test("players may add their own Forever character with a surname", () => {
  const state = normalizeLayout({ accounts: [{ id: "own", nickname: "Owner" }], players: [] });
  const result = authorizeOperation(state, { role: "user", username: "owner", rosterAccountId: "own" }, {
    type: "ADD_PLAYER",
    account: { id: "own", nickname: "Owner" },
    player: { id: "p", accountId: "own", name: "Kaelith", surname: "Duskmere", game: "forever", realm: "", class: "Druid", isAdmin: true }
  });
  assert.equal(result.ok, true);
  assert.equal(result.operation.player.game, "forever");
  assert.equal(result.operation.player.surname, "Duskmere");
  assert.equal(result.operation.player.isAdmin, undefined, "unknown fields are still stripped");
});
