const test = require("node:test");
const assert = require("node:assert/strict");

const {
  applyBoardOperation,
  getOperationPreconditions,
  getOperationVersionConflict,
  isOperationRetrySafe,
  normalizeLayout
} = require("../.server-dist/shared/domain.js");

function layout() {
  return normalizeLayout({
    version: 20,
    rosterVersion: 6,
    boardVersions: { "board-a": 4, "board-b": 9 },
    accounts: [
      { id: "account-1", nickname: "One", server: "" },
      { id: "account-2", nickname: "Two", server: "" },
      { id: "account-3", nickname: "Three", server: "" }
    ],
    players: [
      { id: "p1", accountId: "account-1", name: "P1" },
      { id: "p2", accountId: "account-2", name: "P2" },
      { id: "p3", accountId: "account-3", name: "P3" }
    ],
    boards: [
      { id: "board-a", name: "A", locked: false },
      { id: "board-b", name: "B", locked: false }
    ],
    raids: [
      { id: "raid-a", name: "A1", tier: "board-a", tanks: [], damagers: ["p1", "p2", "p3"], healers: [] },
      { id: "raid-b", name: "B1", tier: "board-b", tanks: [], damagers: [], healers: [] }
    ],
    bench: ["p1", "p2", "p3"]
  });
}

test("administrators editing different boards do not conflict", () => {
  const initial = layout();
  const firstOperation = {
    type: "RENAME_RAID",
    raidId: "raid-a",
    name: "A updated",
    ...getOperationPreconditions(initial, { type: "RENAME_RAID", raidId: "raid-a", name: "A updated" })
  };
  assert.equal(getOperationVersionConflict(initial, firstOperation), null);
  const first = applyBoardOperation(initial, firstOperation);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const secondOperation = {
    type: "CREATE_RAID",
    boardId: "board-b",
    raidId: "raid-b2",
    ...getOperationPreconditions(initial, { type: "CREATE_RAID", boardId: "board-b", raidId: "raid-b2" })
  };
  assert.equal(getOperationVersionConflict(first.state, secondOperation), null);
  const second = applyBoardOperation(first.state, secondOperation);
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.state.boardVersions["board-a"], 5);
  assert.equal(second.state.boardVersions["board-b"], 10);
});

test("a stale command conflicts only when the same board changed", () => {
  const initial = layout();
  const staleOperation = {
    type: "RENAME_RAID",
    raidId: "raid-a",
    name: "Second name",
    ...getOperationPreconditions(initial, { type: "RENAME_RAID", raidId: "raid-a", name: "Second name" })
  };
  const first = applyBoardOperation(initial, {
    type: "RENAME_RAID",
    raidId: "raid-a",
    name: "First name"
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const conflict = getOperationVersionConflict(first.state, staleOperation);
  assert.deepEqual(conflict?.mismatchedBoardIds, ["board-a"]);
  assert.equal(conflict?.rosterMismatch, false);
});

test("roster changes and unrelated board changes use independent versions", () => {
  const initial = layout();
  const boardChange = applyBoardOperation(initial, {
    type: "CREATE_RAID",
    boardId: "board-b",
    raidId: "raid-b2"
  });
  assert.equal(boardChange.ok, true);
  if (!boardChange.ok) return;

  const rosterOperation = {
    type: "UPDATE_PLAYER",
    playerId: "p1",
    updates: { notes: "updated" },
    ...getOperationPreconditions(initial, { type: "UPDATE_PLAYER", playerId: "p1", updates: { notes: "updated" } })
  };
  assert.equal(getOperationVersionConflict(boardChange.state, rosterOperation), null);
  const rosterChange = applyBoardOperation(boardChange.state, rosterOperation);
  assert.equal(rosterChange.ok, true);
  if (!rosterChange.ok) return;
  assert.equal(rosterChange.state.rosterVersion, 7);
  assert.equal(rosterChange.state.boardVersions["board-b"], 10);
});

test("identity-based reorder survives a concurrent reorder and supports moving to the end", () => {
  const initial = layout();
  const concurrent = applyBoardOperation(initial, {
    type: "REORDER",
    containerId: "raid-a::damagers",
    fromIndex: 1,
    toIndex: 3,
    playerId: "p2",
    targetPlayerId: null
  });
  assert.equal(concurrent.ok, true);
  if (!concurrent.ok) return;
  assert.deepEqual(concurrent.state.raids[0].damagers, ["p1", "p3", "p2"]);

  const retried = applyBoardOperation(concurrent.state, {
    type: "REORDER",
    containerId: "raid-a::damagers",
    fromIndex: 0,
    toIndex: 2,
    playerId: "p1",
    targetPlayerId: "p3"
  });
  assert.equal(retried.ok, true);
  if (!retried.ok) return;
  assert.deepEqual(retried.state.raids[0].damagers, ["p3", "p1", "p2"]);
});

test("snapshot replacement remains strict while identity reorder can retry", () => {
  assert.equal(isOperationRetrySafe({ type: "REPLACE_BOARD_RAIDS", boardId: "board-a", raids: [] }), false);
  assert.equal(isOperationRetrySafe({
    type: "REORDER",
    containerId: "raid-a::damagers",
    fromIndex: 0,
    toIndex: 1,
    playerId: "p1",
    targetPlayerId: "p2"
  }), true);
});
