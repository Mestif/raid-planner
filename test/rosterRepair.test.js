const test = require("node:test");
const assert = require("node:assert/strict");

const { repairMissingPlayerRealms } = require("../server/rosterRepair");

test("missing character realms inherit one unambiguous normalized account realm", () => {
  const layout = {
    players: [
      { id: "existing-a", accountId: "account-a", realm: "Twisting Nether" },
      { id: "existing-b", accountId: "account-a", realm: "Twisting-Nether" },
      { id: "missing-a", accountId: "account-a", realm: "" },
      { id: "other-a", accountId: "account-b", realm: "Moonglade" },
      { id: "other-b", accountId: "account-b", realm: "Twisting Nether" },
      { id: "ambiguous", accountId: "account-b", realm: "" }
    ]
  };

  assert.equal(repairMissingPlayerRealms(layout), 1);
  assert.equal(layout.players[2].realm, "twisting-nether");
  assert.equal(layout.players[5].realm, "");
});
