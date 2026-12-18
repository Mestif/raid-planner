const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { LayoutRepository, repairLegacyLayout } = require("../server/layoutRepository");

function layout(version, playerName = "Player") {
  return {
    version,
    accounts: [{ id: "a1", nickname: "Owner", server: "" }],
    players: [{
      id: "p1",
      accountId: "a1",
      name: playerName,
      realm: "",
      class: "Mage",
      color: "#69CCF0",
      tierToken: null,
      notes: "",
      averageItemLevel: null,
      tierPieces: null
    }],
    boards: [{ id: "b1", name: "Board", locked: false }],
    raids: [{ id: "r1", name: "Raid 1", tier: "b1", tanks: [], damagers: ["p1"], healers: [] }],
    bench: []
  };
}

test("SQLite repository imports legacy JSON without modifying it", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-layout-repository-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const legacyFile = path.join(dataDir, "layout.json");
  const legacyText = JSON.stringify(layout(4));
  fs.writeFileSync(legacyFile, legacyText);

  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());
  const imported = repository.readLayout();
  assert.equal(imported.version, 4);
  assert.equal(imported.schemaVersion, 21);
  assert.equal(imported.players[0].lootProfile, "unassigned");
  assert.deepEqual(imported.rosterOrder, ["p1"]);
  assert.deepEqual(imported.boards[0].raidOrder, ["r1"]);
  assert.equal(fs.readFileSync(legacyFile, "utf8"), legacyText);
});

test("SQLite repository writes atomically and keeps rollback snapshots", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-layout-history-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());

  repository.writeLayout(layout(1, "First"));
  repository.database.prepare("UPDATE layout_history SET created_at = ? WHERE version = 1").run(Date.now() - 2 * 60 * 1000);
  repository.writeLayout(layout(2, "Second"));

  assert.equal(repository.readLayout().players[0].name, "Second");
  assert.equal(repository.findRollbackSnapshot(1).players[0].name, "First");
});

test("rollback history keeps one snapshot per bucket and never falls back to a newer state", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-layout-buckets-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());

  for (let index = 1; index <= 40; index += 1) repository.writeLayout(layout(index, `Edit ${index}`));
  const rows = repository.database.prepare("SELECT COUNT(*) AS count FROM layout_history").get().count;
  assert.ok(rows <= 2, `rapid edits collapse into one bucket, got ${rows}`);
  assert.equal(repository.findRollbackSnapshot(1), null);

  const now = Date.now();
  repository.database.prepare("UPDATE layout_history SET created_at = ?").run(now - 30 * 60 * 1000);
  repository.writeLayout(layout(41, "Fresh"));
  assert.equal(repository.findRollbackSnapshot(15).players[0].name, "Edit 40");
});

test("SQLite repository persists idempotency results and settings", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-layout-command-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());

  repository.saveCommandResult("command-1", { ok: true, boardVersion: 8 });
  repository.setSetting("schedule", { cells: [["20.00-23.00"]] });

  assert.deepEqual(repository.getCommandResult("command-1"), { ok: true, boardVersion: 8 });
  assert.deepEqual(repository.getSetting("schedule"), { cells: [["20.00-23.00"]] });
});

test("SQLite repository versions loot catalogs and protects immutable versions", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-loot-catalog-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());
  const catalog = {
    schemaVersion: 1,
    id: "season-test",
    version: "1",
    name: "Season Test",
    season: "Test S1",
    bosses: [{ id: "boss", instance: "Raid", name: "Boss", itemLevel: { Normal: 1, Heroic: 2, Mythic: 3 }, items: [{ id: "item", name: "Trinket", kind: "trinket", slot: "trinket" }] }],
    bisRules: []
  };
  repository.ensureLootCatalog(catalog, "test");
  assert.deepEqual(repository.getActiveLootCatalog(), catalog);
  assert.equal(repository.listLootCatalogVersions()[0].items, 1);
  repository.saveLootCatalog(catalog, "test");
  assert.throws(() => repository.saveLootCatalog({ ...catalog, name: "Changed" }, "test"), /already exists/);
  repository.saveLootCatalog({ ...catalog, version: "2", name: "Changed" }, "test");
  assert.equal(repository.getActiveLootCatalog().version, "2");
  assert.equal(repository.listLootCatalogVersions().length, 2);
});

test("SQLite repository registers a preview catalog without activating it", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-loot-catalog-preview-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());
  const active = {
    schemaVersion: 1,
    id: "season-one",
    version: "1",
    name: "Season One",
    season: "S1",
    bosses: [],
    bisRules: []
  };
  const preview = { ...active, id: "season-two", name: "Season Two PTR", season: "S2 PTR" };

  repository.ensureLootCatalog(active);
  repository.registerLootCatalog(preview, "bundled-ptr");

  assert.equal(repository.getActiveLootCatalog().id, "season-one");
  assert.deepEqual(repository.getLootCatalog("season-two", "1"), preview);
  assert.equal(repository.listLootCatalogVersions().some((entry) => entry.catalogId === "season-two"), true);
});

test("SQLite repository upgrades only an active bundled loot catalog", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-loot-catalog-upgrade-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());
  const bundled = {
    schemaVersion: 1,
    id: "bundled-season",
    version: "1",
    name: "Bundled Season",
    season: "Test S1",
    bosses: [],
    bisRules: []
  };

  repository.ensureLootCatalog(bundled);
  repository.ensureLootCatalog({ ...bundled, version: "2", bisRules: [{ id: "new-rule", itemId: "missing", rank: 1 }] });
  assert.equal(repository.getActiveLootCatalog().version, "2");

  const adminCatalog = { ...bundled, version: "admin-1", name: "Admin Catalog" };
  repository.saveLootCatalog(adminCatalog, "admin");
  repository.ensureLootCatalog({ ...bundled, version: "3" });
  assert.deepEqual(repository.getActiveLootCatalog(), adminCatalog);
});

test("SQLite repository promotes a new bundled season without replacing an admin catalog", (context) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wow-loot-catalog-season-promotion-"));
  context.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const repository = new LayoutRepository({ dataDir });
  context.after(() => repository.close());
  const seasonOne = {
    schemaVersion: 1,
    id: "season-one",
    version: "1",
    name: "Season One",
    season: "S1",
    bosses: [],
    bisRules: []
  };
  const seasonTwo = { ...seasonOne, id: "season-two", version: "2", name: "Season Two", season: "S2" };
  const migration = {
    replaceCatalogIds: [seasonOne.id, seasonTwo.id],
    replaceCreatedBy: ["bundled", "bundled-ptr"]
  };

  repository.ensureLootCatalog(seasonOne, "bundled");
  repository.ensureLootCatalog(seasonTwo, "bundled", migration);
  assert.deepEqual(repository.getActiveLootCatalog(), seasonTwo);

  const adminCatalog = { ...seasonOne, id: "custom", version: "admin", name: "Custom" };
  repository.saveLootCatalog(adminCatalog, "admin");
  const nextBundledSeason = { ...seasonTwo, version: "3" };
  repository.ensureLootCatalog(nextBundledSeason, "bundled", migration);
  assert.deepEqual(repository.getActiveLootCatalog(), adminCatalog);
  assert.deepEqual(repository.getLootCatalog(seasonTwo.id, "3"), nextBundledSeason);
});

test("legacy repair removes only byte-identical duplicate entities", () => {
  const source = layout(1);
  source.players.push({ ...source.players[0] });
  assert.equal(repairLegacyLayout(source).players.length, 1);

  source.players[1] = { ...source.players[0], name: "Different" };
  assert.throws(() => repairLegacyLayout(source), /Conflicting duplicate player id/);
});
