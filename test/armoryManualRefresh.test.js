const test = require("node:test");
const assert = require("node:assert/strict");

const { playerBelongsToActor } = require("../server/auth");
const {
  MANUAL_ARMORY_REFRESH_COOLDOWN_MS,
  createManualArmoryRefreshService
} = require("../server/armoryManualRefresh");

function layout() {
  return {
    accounts: [
      { id: "owned", nickname: "Owner" },
      { id: "other", nickname: "Other" }
    ],
    players: [
      { id: "owned-player", accountId: "owned", name: "Owned", realm: "Silvermoon" },
      { id: "other-player", accountId: "other", name: "Other", realm: "Draenor" }
    ]
  };
}

test("manual Armory refresh is ownership-scoped and limited to once per ten minutes", async () => {
  let currentTime = 1_000_000;
  let cooldowns = {};
  let requests = 0;
  const applied = [];
  const cooldownEvents = [];
  const service = createManualArmoryRefreshService({
    getConfig: () => ({ clientId: "id", clientSecret: "secret", region: "eu" }),
    getLayout: layout,
    getCooldowns: () => cooldowns,
    setCooldowns: (value) => {
      cooldowns = value;
    },
    blizzardService: {
      getCharacterEquipment: async (_config, realm, name) => {
        requests += 1;
        return { status: 200, data: { realm, name } };
      }
    },
    applyResults: async (results) => {
      applied.push(results);
      return { updated: results.length };
    },
    canRefreshPlayer: playerBelongsToActor,
    onCooldown: (event) => cooldownEvents.push(event),
    now: () => currentTime
  });
  const owner = { role: "user", username: "Owner" };

  const forbidden = await service.refresh(owner, "other-player");
  assert.equal(forbidden.status, 403);
  assert.equal(requests, 0);

  const first = await service.refresh(owner, "owned-player");
  assert.equal(first.ok, true);
  assert.equal(first.nextAllowedAt, currentTime + MANUAL_ARMORY_REFRESH_COOLDOWN_MS);
  assert.equal(requests, 1);
  assert.equal(applied.length, 1);
  assert.deepEqual(cooldownEvents[0], {
    playerId: "owned-player",
    lastRequestedAt: currentTime,
    nextAllowedAt: currentTime + MANUAL_ARMORY_REFRESH_COOLDOWN_MS
  });

  const limited = await service.refresh(owner, "owned-player");
  assert.equal(limited.status, 429);
  assert.equal(limited.retryAfterMs, MANUAL_ARMORY_REFRESH_COOLDOWN_MS);
  assert.equal(requests, 1);

  const ownerStatus = service.getStatus(owner);
  assert.deepEqual(Object.keys(ownerStatus.players), ["owned-player"]);

  currentTime += MANUAL_ARMORY_REFRESH_COOLDOWN_MS;
  const refreshedAgain = await service.refresh(owner, "owned-player");
  assert.equal(refreshedAgain.ok, true);
  assert.equal(requests, 2);

  const adminRefresh = await service.refresh({ role: "admin" }, "other-player");
  assert.equal(adminRefresh.ok, true);
  assert.equal(requests, 3);
});

test("a missing Armory character can be corrected and retried immediately", async () => {
  const currentLayout = layout();
  let cooldowns = {};
  let requests = 0;
  const cooldownEvents = [];
  const service = createManualArmoryRefreshService({
    getConfig: () => ({ clientId: "id", clientSecret: "secret", region: "eu" }),
    getLayout: () => currentLayout,
    getCooldowns: () => cooldowns,
    setCooldowns: (value) => {
      cooldowns = value;
    },
    blizzardService: {
      getCharacterEquipment: async () => {
        requests += 1;
        return requests === 1 ? { status: 404 } : { status: 200, data: {} };
      }
    },
    applyResults: async () => ({ updated: 1 }),
    canRefreshPlayer: playerBelongsToActor,
    onCooldown: (event) => cooldownEvents.push(event),
    now: () => 1_000_000
  });
  const owner = { role: "user", username: "Owner" };

  const missing = await service.refresh(owner, "owned-player");
  assert.equal(missing.status, 404);
  assert.match(missing.error, /Owned-Silvermoon/);
  assert.equal(missing.nextAllowedAt, undefined);
  assert.deepEqual(cooldowns, {});
  assert.deepEqual(cooldownEvents.at(-1), {
    playerId: "owned-player",
    lastRequestedAt: 0,
    nextAllowedAt: 0
  });

  const sameIdentity = await service.refresh(owner, "owned-player");
  assert.equal(sameIdentity.status, 429);
  assert.equal(requests, 1);

  currentLayout.players[0].name = "Ownedfixed";
  const corrected = await service.refresh(owner, "owned-player");
  assert.equal(corrected.ok, true);
  assert.equal(requests, 2);
});
