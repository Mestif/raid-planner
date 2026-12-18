const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { ensureState, validateLayout } = require("./boardOps");

// Откат предлагает 1, 5 и 15 минут, поэтому история должна покрывать 15+ минут при любой
// частоте правок. Внутри одного интервала HISTORY_BUCKET_MS хранится только последний снимок:
// при активном перетаскивании 30 «сырых» снимков раньше покрывали меньше минуты.
const HISTORY_MAX_AGE_MS = 20 * 60 * 1000;
const HISTORY_BUCKET_MS = 15 * 1000;
const HISTORY_MAX_ENTRIES = Math.ceil(HISTORY_MAX_AGE_MS / HISTORY_BUCKET_MS) + 5;

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

function runTransaction(database, work) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function dedupeIdenticalEntities(rows, entityName) {
  if (!Array.isArray(rows)) return [];
  const byId = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id) continue;
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    if (JSON.stringify(existing) !== JSON.stringify(row)) {
      throw new Error(`Conflicting duplicate ${entityName} id: ${row.id}`);
    }
  }
  return [...byId.values()];
}

function repairLegacyLayout(layout) {
  return {
    ...layout,
    accounts: dedupeIdenticalEntities(layout?.accounts, "account"),
    players: dedupeIdenticalEntities(layout?.players, "player"),
    boards: dedupeIdenticalEntities(layout?.boards, "board"),
    raids: dedupeIdenticalEntities(layout?.raids, "raid"),
    bench: [...new Set(Array.isArray(layout?.bench) ? layout.bench.filter(Boolean) : [])]
  };
}

class LayoutRepository {
  constructor(options = {}) {
    this.dataDir = options.dataDir || path.join(__dirname, "data");
    this.databaseFile = options.databaseFile || path.join(this.dataDir, "planner.sqlite");
    this.legacyLayoutFile = options.legacyLayoutFile || path.join(this.dataDir, "layout.json");
    this.legacySettingsFile = options.legacySettingsFile || path.join(this.dataDir, "settings.json");
    this.legacyScheduleFile = options.legacyScheduleFile || path.join(this.dataDir, "schedule.json");
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.database = new DatabaseSync(this.databaseFile);
    this.database.exec("PRAGMA journal_mode = WAL");
    this.database.exec("PRAGMA synchronous = NORMAL");
    this.database.exec("PRAGMA busy_timeout = 5000");
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS layout_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version INTEGER NOT NULL,
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS layout_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS layout_history_created_at_idx ON layout_history(created_at);
      CREATE TABLE IF NOT EXISTS processed_commands (
        command_id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        result_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS loot_catalog_versions (
        catalog_id TEXT NOT NULL,
        version TEXT NOT NULL,
        json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        created_by TEXT NOT NULL,
        PRIMARY KEY (catalog_id, version)
      );
      CREATE TABLE IF NOT EXISTS active_loot_catalog (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        catalog_id TEXT NOT NULL,
        version TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.importLegacyData();
  }

  importLegacyData() {
    const existing = this.database.prepare("SELECT id FROM layout_state WHERE id = 1").get();
    if (!existing) {
      const legacy = readJsonFile(this.legacyLayoutFile);
      if (legacy) {
        const normalized = ensureState(repairLegacyLayout(legacy));
        const issues = validateLayout(normalized);
        if (issues.length > 0) {
          const error = new Error("Legacy layout failed invariant validation");
          error.issues = issues;
          throw error;
        }
        this.writeLayout(normalized, { skipHistory: true });
      }
    }
    if (!this.getSetting("blizzard")) {
      const settings = readJsonFile(this.legacySettingsFile);
      if (settings) this.setSetting("blizzard", settings);
    }
    if (!this.getSetting("schedule")) {
      const schedule = readJsonFile(this.legacyScheduleFile);
      if (schedule) this.setSetting("schedule", schedule);
    }
  }

  readLayout() {
    const row = this.database.prepare("SELECT json FROM layout_state WHERE id = 1").get();
    if (!row) return null;
    return ensureState(JSON.parse(row.json));
  }

  writeLayout(data, options = {}) {
    const normalized = ensureState(data);
    const issues = validateLayout(normalized);
    if (issues.length > 0) {
      const error = new Error("Layout failed invariant validation");
      error.issues = issues;
      throw error;
    }
    const now = Date.now();
    const json = JSON.stringify(normalized);
    runTransaction(this.database, () => {
      this.database.prepare(`
        INSERT INTO layout_state (id, version, json, updated_at)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET version = excluded.version, json = excluded.json, updated_at = excluded.updated_at
      `).run(normalized.version, json, now);
      if (!options.skipHistory) {
        const bucketStart = now - (now % HISTORY_BUCKET_MS);
        this.database.prepare("DELETE FROM layout_history WHERE created_at >= ?").run(bucketStart);
        this.database.prepare(
          "INSERT INTO layout_history (version, created_at, json) VALUES (?, ?, ?)"
        ).run(normalized.version, now, json);
        // Самый свежий снимок за границей окна сохраняем: это состояние на начало окна,
        // если до него долго не было правок.
        this.database.prepare(`
          DELETE FROM layout_history
          WHERE created_at < (SELECT MAX(created_at) FROM layout_history WHERE created_at <= ?)
        `).run(now - HISTORY_MAX_AGE_MS);
        this.database.exec(`
          DELETE FROM layout_history
          WHERE id NOT IN (SELECT id FROM layout_history ORDER BY id DESC LIMIT ${HISTORY_MAX_ENTRIES})
        `);
      }
      if (options.commandId && options.commandResult) {
        this.database.prepare(`
          INSERT OR REPLACE INTO processed_commands (command_id, created_at, result_json)
          VALUES (?, ?, ?)
        `).run(options.commandId, now, JSON.stringify(options.commandResult));
        this.database.prepare("DELETE FROM processed_commands WHERE created_at < ?").run(now - 24 * 60 * 60 * 1000);
      }
    });
    return normalized;
  }

  findRollbackSnapshot(minutes) {
    const cutoff = Date.now() - Number(minutes) * 60 * 1000;
    // Состояние на момент cutoff — последний снимок не позже него. Если такого нет, честно
    // возвращаем null, а не самый старый снимок: иначе «откат на 15 минут» молча откатывал бы
    // на несколько секунд.
    const row = this.database.prepare(
      "SELECT json FROM layout_history WHERE created_at <= ? ORDER BY created_at DESC, id DESC LIMIT 1"
    ).get(cutoff);
    return row ? ensureState(JSON.parse(row.json)) : null;
  }

  getCommandResult(commandId) {
    const row = this.database.prepare(
      "SELECT result_json FROM processed_commands WHERE command_id = ?"
    ).get(commandId);
    return row ? JSON.parse(row.result_json) : null;
  }

  saveCommandResult(commandId, result) {
    const now = Date.now();
    this.database.prepare(`
      INSERT OR REPLACE INTO processed_commands (command_id, created_at, result_json)
      VALUES (?, ?, ?)
    `).run(commandId, now, JSON.stringify(result));
    this.database.prepare("DELETE FROM processed_commands WHERE created_at < ?").run(now - 24 * 60 * 60 * 1000);
  }

  getSetting(key) {
    const row = this.database.prepare("SELECT json FROM app_settings WHERE key = ?").get(key);
    return row ? JSON.parse(row.json) : null;
  }

  setSetting(key, value) {
    this.database.prepare(`
      INSERT INTO app_settings (key, json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), Date.now());
  }

  getActiveLootCatalog() {
    const row = this.database.prepare(`
      SELECT versions.json
      FROM active_loot_catalog AS active
      JOIN loot_catalog_versions AS versions
        ON versions.catalog_id = active.catalog_id AND versions.version = active.version
      WHERE active.id = 1
    `).get();
    return row ? JSON.parse(row.json) : null;
  }

  getLootCatalog(catalogId, version) {
    const row = version
      ? this.database.prepare(`
          SELECT json
          FROM loot_catalog_versions
          WHERE catalog_id = ? AND version = ?
        `).get(catalogId, version)
      : this.database.prepare(`
          SELECT json
          FROM loot_catalog_versions
          WHERE catalog_id = ?
          ORDER BY created_at DESC
          LIMIT 1
        `).get(catalogId);
    return row ? JSON.parse(row.json) : null;
  }

  registerLootCatalog(catalog, createdBy = "bundled") {
    const existing = this.database.prepare(
      "SELECT json FROM loot_catalog_versions WHERE catalog_id = ? AND version = ?"
    ).get(catalog.id, catalog.version);
    const json = JSON.stringify(catalog);
    if (existing && existing.json !== json) {
      throw new Error("Loot catalog version already exists with different data");
    }
    if (!existing) {
      this.database.prepare(`
        INSERT INTO loot_catalog_versions (catalog_id, version, json, created_at, created_by)
        VALUES (?, ?, ?, ?, ?)
      `).run(catalog.id, catalog.version, json, Date.now(), createdBy);
    }
    return catalog;
  }

  saveLootCatalog(catalog, createdBy = "admin") {
    const now = Date.now();
    const json = JSON.stringify(catalog);
    runTransaction(this.database, () => {
      const existing = this.database.prepare(
        "SELECT json FROM loot_catalog_versions WHERE catalog_id = ? AND version = ?"
      ).get(catalog.id, catalog.version);
      if (existing && existing.json !== json) {
        throw new Error("Loot catalog version already exists with different data");
      }
      if (!existing) {
        this.database.prepare(`
          INSERT INTO loot_catalog_versions (catalog_id, version, json, created_at, created_by)
          VALUES (?, ?, ?, ?, ?)
        `).run(catalog.id, catalog.version, json, now, createdBy);
      }
      this.database.prepare(`
        INSERT INTO active_loot_catalog (id, catalog_id, version, updated_at)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          catalog_id = excluded.catalog_id,
          version = excluded.version,
          updated_at = excluded.updated_at
      `).run(catalog.id, catalog.version, now);
    });
    return catalog;
  }

  ensureLootCatalog(catalog, createdBy = "bundled", options = {}) {
    this.registerLootCatalog(catalog, createdBy);
    const activeRow = this.database.prepare(`
      SELECT versions.json, versions.created_by AS createdBy
      FROM active_loot_catalog AS active
      JOIN loot_catalog_versions AS versions
        ON versions.catalog_id = active.catalog_id AND versions.version = active.version
      WHERE active.id = 1
    `).get();
    if (!activeRow) return this.saveLootCatalog(catalog, createdBy);
    const active = JSON.parse(activeRow.json);
    const replaceCatalogIds = new Set(Array.isArray(options.replaceCatalogIds) ? options.replaceCatalogIds : []);
    const replaceCreatedBy = new Set(Array.isArray(options.replaceCreatedBy)
      ? options.replaceCreatedBy
      : [createdBy]);
    const replaceableCatalog = active.id === catalog.id || replaceCatalogIds.has(active.id);
    if (replaceableCatalog && active.version !== catalog.version && replaceCreatedBy.has(activeRow.createdBy)) {
      return this.saveLootCatalog(catalog, createdBy);
    }
    return active;
  }

  listLootCatalogIds() {
    return this.database.prepare("SELECT DISTINCT catalog_id AS catalogId FROM loot_catalog_versions")
      .all()
      .map((row) => row.catalogId);
  }

  listLootCatalogVersions() {
    return this.database.prepare(`
      SELECT catalog_id AS catalogId, version, json, created_at AS createdAt, created_by AS createdBy
      FROM loot_catalog_versions
      ORDER BY created_at DESC
    `).all().map((row) => {
      const catalog = JSON.parse(row.json);
      return {
        catalogId: row.catalogId,
        version: row.version,
        name: catalog.name,
        season: catalog.season,
        bosses: Array.isArray(catalog.bosses) ? catalog.bosses.length : 0,
        items: Array.isArray(catalog.bosses)
          ? catalog.bosses.reduce((sum, boss) => sum + (Array.isArray(boss.items) ? boss.items.length : 0), 0)
          : 0,
        bisRules: Array.isArray(catalog.bisRules) ? catalog.bisRules.length : 0,
        createdAt: row.createdAt,
        createdBy: row.createdBy
      };
    });
  }

  close() {
    this.database.close();
  }
}

function createLayoutRepository(options) {
  return new LayoutRepository(options);
}

module.exports = { LayoutRepository, createLayoutRepository, repairLegacyLayout };
