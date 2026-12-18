const MANUAL_ARMORY_REFRESH_COOLDOWN_MS = 10 * 60 * 1000;
// После «не найден» повтор сразу разрешён только с исправленным ником или сервером.
// С тем же именем — не чаще раза в минуту, иначе ключ сервера можно бесконечно дёргать.
const INVALID_IDENTITY_RETRY_MS = 60 * 1000;

function isForeverPlayer(player) {
  return player?.game === "forever";
}

function armoryIdentity(player) {
  if (isForeverPlayer(player)) {
    return `forever:${String(player.name || "").trim().toLowerCase()}-${String(player.surname || "").trim().toLowerCase()}`;
  }
  return `${String(player.realm || "").trim().toLowerCase()}/${String(player.name || "").trim().toLowerCase()}`;
}

/** Shown in messages: "Name-realm" for retail, "Name Surname" for WoW: Forever. */
function armoryDisplayName(player) {
  return isForeverPlayer(player) ? `${player.name} ${player.surname || ""}`.trim() : `${player.name}-${player.realm}`;
}

function hasArmoryIdentity(player) {
  return isForeverPlayer(player)
    ? typeof player.surname === "string" && Boolean(player.surname.trim())
    : typeof player.realm === "string" && Boolean(player.realm.trim());
}

function fetchArmoryCharacter(blizzardService, config, player, options) {
  return isForeverPlayer(player)
    ? blizzardService.getForeverCharacter(config, player.name, player.surname)
    : blizzardService.getCharacterEquipment(config, player.realm, player.name, options);
}

function normalizeCooldowns(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([playerId, timestamp]) => (
        typeof playerId === "string" &&
        playerId.length > 0 &&
        typeof timestamp === "number" &&
        Number.isFinite(timestamp) &&
        timestamp > 0
      ))
  );
}

function createManualArmoryRefreshService(options) {
  const {
    getConfig,
    getLayout,
    getCooldowns,
    setCooldowns,
    blizzardService,
    applyResults,
    canRefreshPlayer,
    onCooldown = () => {},
    now = Date.now,
    cooldownMs = MANUAL_ARMORY_REFRESH_COOLDOWN_MS,
    invalidIdentityRetryMs = INVALID_IDENTITY_RETRY_MS
  } = options;
  const invalidIdentities = new Map();

  function getStatus(actor) {
    const layout = getLayout();
    const cooldowns = normalizeCooldowns(getCooldowns());
    const currentTime = now();
    const players = {};
    for (const player of layout?.players ?? []) {
      if (!canRefreshPlayer(layout, actor, player.id)) continue;
      const lastRequestedAt = cooldowns[player.id];
      if (!lastRequestedAt) continue;
      const nextAllowedAt = lastRequestedAt + cooldownMs;
      if (nextAllowedAt > currentTime) {
        players[player.id] = { lastRequestedAt, nextAllowedAt };
      }
    }
    return { cooldownMs, serverNow: currentTime, players };
  }

  async function refresh(actor, playerId) {
    const layout = getLayout();
    const player = layout?.players?.find((candidate) => candidate.id === playerId);
    if (!player) return { ok: false, status: 404, error: "Персонаж не найден" };
    if (!canRefreshPlayer(layout, actor, player.id)) {
      return { ok: false, status: 403, error: "Можно обновлять только своих персонажей" };
    }
    if (isForeverPlayer(player)) {
      if (typeof player.surname !== "string" || !player.surname.trim()) {
        return { ok: false, status: 400, error: "Сначала укажите фамилию персонажа" };
      }
    } else if (typeof player.realm !== "string" || !player.realm.trim()) {
      return { ok: false, status: 400, error: "Сначала укажите сервер персонажа" };
    }
    const config = getConfig();
    if (!config?.clientId || !config?.clientSecret) {
      return { ok: false, status: 503, error: "API ключи Blizzard не настроены" };
    }

    const requestedAt = now();
    const identity = armoryIdentity(player);
    const invalid = invalidIdentities.get(player.id);
    if (invalid && invalid.identity === identity && invalid.at + invalidIdentityRetryMs > requestedAt) {
      const retryAt = invalid.at + invalidIdentityRetryMs;
      return {
        ok: false,
        status: 429,
        error: isForeverPlayer(player)
          ? "Blizzard не нашёл персонажа. Исправьте имя или фамилию, либо повторите через минуту"
          : "Blizzard не нашёл персонажа. Исправьте ник или сервер, либо повторите через минуту",
        retryAfterMs: retryAt - requestedAt,
        nextAllowedAt: retryAt
      };
    }
    invalidIdentities.delete(player.id);
    const cooldowns = normalizeCooldowns(getCooldowns());
    const nextAllowedAt = (cooldowns[player.id] ?? 0) + cooldownMs;
    if (nextAllowedAt > requestedAt) {
      return {
        ok: false,
        status: 429,
        error: "Персонажа можно обновлять из Армори раз в 10 минут",
        retryAfterMs: nextAllowedAt - requestedAt,
        nextAllowedAt
      };
    }

    const activePlayerIds = new Set((layout.players ?? []).map((candidate) => candidate.id));
    const recentCooldowns = Object.fromEntries(
      Object.entries(cooldowns).filter(([id, timestamp]) => (
        activePlayerIds.has(id) && timestamp + 24 * 60 * 60 * 1000 > requestedAt
      ))
    );
    recentCooldowns[player.id] = requestedAt;
    setCooldowns(recentCooldowns);
    onCooldown({
      playerId: player.id,
      lastRequestedAt: requestedAt,
      nextAllowedAt: requestedAt + cooldownMs
    });

    const response = await fetchArmoryCharacter(blizzardService, config, player);
    if (response.status !== 200) {
      const notFound = response.status === 404;
      const invalidIdentity = response.status === 400 || notFound;
      if (invalidIdentity) {
        invalidIdentities.set(player.id, { identity, at: requestedAt });
        const latestCooldowns = normalizeCooldowns(getCooldowns());
        delete latestCooldowns[player.id];
        setCooldowns(latestCooldowns);
        onCooldown({
          playerId: player.id,
          lastRequestedAt: 0,
          nextAllowedAt: 0
        });
      }
      return {
        ok: false,
        status: response.status >= 400 && response.status <= 599 ? response.status : 502,
        error: notFound
          ? isForeverPlayer(player)
            ? `Blizzard не нашёл ${armoryDisplayName(player)}. Проверьте имя и фамилию; если всё верно, у игрока закрыт доступ сайтам в настройках конфиденциальности аккаунта`
            : `Blizzard не нашёл ${armoryDisplayName(player)}. Проверьте каждую букву и акцент в имени`
          : "Blizzard Armory не ответил",
        ...(!invalidIdentity ? { nextAllowedAt: requestedAt + cooldownMs } : {})
      };
    }

    const applied = await applyResults([{ playerId: player.id, data: response.data }]);
    return {
      ok: true,
      status: 200,
      playerId: player.id,
      refreshedAt: requestedAt,
      nextAllowedAt: requestedAt + cooldownMs,
      updated: (applied.updated ?? 0) > 0
    };
  }

  return { getStatus, refresh };
}

module.exports = {
  MANUAL_ARMORY_REFRESH_COOLDOWN_MS,
  fetchArmoryCharacter,
  hasArmoryIdentity,
  isForeverPlayer,
  createManualArmoryRefreshService,
  normalizeCooldowns
};
