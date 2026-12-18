const crypto = require("crypto");
const { applyBoardOperation, ensureState } = require("./boardOps");
const { buildArmoryPlayerUpdates } = require("../.server-dist/shared/armory.js");
const { fetchArmoryCharacter, hasArmoryIdentity } = require("./armoryManualRefresh");

const DEFAULT_ARMORY_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const DEFAULT_ARMORY_REQUEST_DELAY_MS = 600;
const DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_PROFILE_REFRESH_TTL_MS = 24 * 60 * 60 * 1000;

function delay(milliseconds) {
  if (milliseconds <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function prioritizeMissingGear(players) {
  return [...players].sort((left, right) => {
    const leftMissing = left.averageItemLevel == null || left.averageItemLevel === 0;
    const rightMissing = right.averageItemLevel == null || right.averageItemLevel === 0;
    return Number(rightMissing) - Number(leftMissing);
  });
}

function assignedPlayerIds(layout) {
  const ids = new Set();
  for (const raid of layout?.raids ?? []) {
    for (const role of ["tanks", "damagers", "healers"]) {
      for (const playerId of raid?.[role] ?? []) ids.add(playerId);
    }
  }
  return ids;
}

function selectPlayersForRefresh(
  layout,
  now,
  activeRefreshTtlMs,
  inactiveRefreshTtlMs
) {
  const assigned = assignedPlayerIds(layout);
  return prioritizeMissingGear(
    (layout?.players ?? []).filter((player) => {
      if (!hasArmoryIdentity(player)) return false;
      const updatedAt = Number(player.armoryUpdatedAt) || 0;
      const refreshTtl = assigned.has(player.id) ? activeRefreshTtlMs : inactiveRefreshTtlMs;
      return updatedAt <= 0 || now - updatedAt >= refreshTtl;
    })
  );
}

function changedUpdates(player, updates) {
  return Object.fromEntries(Object.entries(updates).filter(([key, value]) => {
    return JSON.stringify(player[key]) !== JSON.stringify(value);
  }));
}

async function applyArmoryResults({ repository, runWithWriteLock, emitOperation, results }) {
  return runWithWriteLock(async () => {
    const stored = repository.readLayout();
    if (!stored) return { updated: 0, operations: [] };
    let state = ensureState(stored);
    const operations = [];
    const runId = crypto.randomUUID();

    for (const result of results) {
      const player = state.players.find((candidate) => candidate.id === result.playerId);
      if (!player) continue;
      const updates = changedUpdates(player, buildArmoryPlayerUpdates(player, result.data));
      if (Object.keys(updates).length === 0) continue;
      const applied = applyBoardOperation(state, { type: "UPDATE_PLAYER", playerId: player.id, updates });
      if (!applied.ok) continue;
      state = applied.state;
      const commandId = `server-armory:${runId}:${player.id}`;
      operations.push({
        type: "UPDATE_PLAYER",
        playerId: player.id,
        updates,
        ...applied.broadcast,
        commandId,
        clientOpId: commandId,
        layoutVersion: state.version,
        boardVersion: state.version,
        boardVersions: {},
        removedBoardIds: [],
        rosterVersion: state.rosterVersion,
        rosterChanged: true
      });
    }

    if (operations.length === 0) return { updated: 0, operations };
    repository.writeLayout(state);
    for (const operation of operations) emitOperation(operation);
    return { updated: operations.length, operations };
  });
}

function createArmoryScheduler(options) {
  const {
    getConfig,
    getLayout,
    blizzardService,
    applyResults,
    logger = console,
    intervalMs = DEFAULT_ARMORY_REFRESH_INTERVAL_MS,
    requestDelayMs = DEFAULT_ARMORY_REQUEST_DELAY_MS,
    activeRefreshTtlMs = intervalMs,
    inactiveRefreshTtlMs = DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS,
    profileRefreshTtlMs = DEFAULT_PROFILE_REFRESH_TTL_MS,
    now = Date.now
  } = options;
  let timer = null;
  let running = null;

  function refreshNow() {
    if (running) return running;
    running = (async () => {
      const config = getConfig();
      if (!config?.clientId || !config?.clientSecret) {
        return { skipped: true, reason: "not-configured", requested: 0, received: 0, updated: 0, failed: 0 };
      }
      const layout = getLayout();
      const refreshedAt = now();
      const players = selectPlayersForRefresh(
        layout,
        refreshedAt,
        activeRefreshTtlMs,
        inactiveRefreshTtlMs
      );
      const results = [];
      let failed = 0;
      for (let index = 0; index < players.length; index += 1) {
        const player = players[index];
        try {
          const profileUpdatedAt = Number(player.profileUpdatedAt) || 0;
          const response = await fetchArmoryCharacter(blizzardService, config, player, {
            includeProfile: profileUpdatedAt <= 0 || refreshedAt - profileUpdatedAt >= profileRefreshTtlMs
          });
          if (response.status === 200) results.push({ playerId: player.id, data: response.data });
          else failed += 1;
        } catch (error) {
          failed += 1;
          logger.warn?.(`[Armory] ${player.name}@${player.realm || player.surname || ""}: ${error.message || error}`);
        }
        if (index + 1 < players.length) await delay(requestDelayMs);
      }
      const applied = results.length > 0 ? await applyResults(results) : { updated: 0 };
      const summary = {
        skipped: false,
        requested: players.length,
        received: results.length,
        updated: applied.updated ?? 0,
        failed
      };
      logger.info?.(`[Armory] Automatic refresh: ${summary.updated} updated, ${summary.failed} failed, ${summary.requested} requested`);
      return summary;
    })().finally(() => {
      running = null;
    });
    return running;
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => {
      void refreshNow().catch((error) => logger.error?.("[Armory] Automatic refresh failed", error));
    }, intervalMs);
    timer.unref?.();
    logger.info?.(`[Armory] Server refresh scheduled every ${Math.round(intervalMs / 60_000)} minutes`);
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  return { refreshNow, start, stop };
}

module.exports = {
  DEFAULT_INACTIVE_ARMORY_REFRESH_TTL_MS,
  DEFAULT_ARMORY_REFRESH_INTERVAL_MS,
  DEFAULT_ARMORY_REQUEST_DELAY_MS,
  DEFAULT_PROFILE_REFRESH_TTL_MS,
  applyArmoryResults,
  createArmoryScheduler,
  prioritizeMissingGear,
  selectPlayersForRefresh
};
