const test = require("node:test");
const assert = require("node:assert/strict");

const { buildRaidGearPlan } = require("../.server-dist/shared/raidGearPlan.js");

test("raid gear preview separates active mains, alts and composition-only characters", () => {
  const players = [
    { id: "main-m", lootPriority: 1, tierToken: "M1", isGeared: false },
    { id: "main-z", lootPriority: 1, tierToken: "Z1", isGeared: false },
    { id: "alt-v", lootPriority: 2, tierToken: "V2", isGeared: false },
    { id: "later-d", lootPriority: 3, tierToken: "D3", isGeared: false },
    { id: "geared-main", lootPriority: 1, tierToken: "D1", isGeared: true },
    { id: "unknown", lootPriority: null, tierToken: null, isGeared: false },
    { id: "main-m", lootPriority: 1, tierToken: "M1", isGeared: false }
  ];

  const plan = buildRaidGearPlan(players, 2);
  assert.equal(plan.totalCharacters, 6);
  assert.equal(plan.gearingCount, 3);
  assert.equal(plan.mainsCount, 2);
  assert.equal(plan.altsCount, 1);
  assert.equal(plan.compositionOnlyCount, 3);
  assert.deepEqual(plan.groups, [
    {
      priority: 1,
      playerIds: ["main-m", "main-z"],
      tierCounts: { M: 1, Z: 1 }
    },
    {
      priority: 2,
      playerIds: ["alt-v"],
      tierCounts: { V: 1 }
    }
  ]);
});
