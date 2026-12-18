const fs = require("fs");
const path = require("path");
const {
  dedupeMidnightRaidLockouts,
  getLastWeeklyResetAt: getSharedWeeklyResetAt,
  normalizeCurrentMidnightRaid,
  normalizeTrackedRaidDifficulty
} = require("../.server-dist/shared/midnightRaids.js");
const {
  normalizeBlizzardCharacterSlug,
  normalizeBlizzardGuildSlug,
  normalizeBlizzardRealmSlug
} = require("../.server-dist/shared/blizzardIdentifiers.js");

const CLASS_BY_ID = {
  1: "Warrior",
  2: "Paladin",
  3: "Hunter",
  4: "Rogue",
  5: "Priest",
  6: "Death Knight",
  7: "Shaman",
  8: "Mage",
  9: "Warlock",
  10: "Monk",
  11: "Druid",
  12: "Demon Hunter",
  13: "Evoker"
};

function normalizeRegion(value) {
  const region = String(value || "eu").trim().toLowerCase();
  return ["eu", "us", "kr", "tw"].includes(region) ? region : "eu";
}

function normalizeRealm(value) {
  return normalizeBlizzardRealmSlug(value);
}

function normalizeCharacterName(value) {
  return normalizeBlizzardCharacterSlug(value);
}

// Realm/name slugs become URL path segments: reject anything that could escape the character path.
function isSafePathSegment(value) {
  return value.length <= 64 && !/^\.+$/.test(value) && !/[\/\\?#%\u0000-\u001f]/.test(value);
}

function regionEndpoints(region) {
  return {
    baseUrl: `https://${region}.api.blizzard.com`,
    profileNamespace: `profile-${region}`,
    staticNamespace: `static-${region}`
  };
}

/**
 * WoW: Forever (realmless): characters are "{name}-{surname}", namespaces carry
 * a "-forever" suffix. Found by the community in Nov 2026, not officially documented.
 */
function foreverEndpoints(region) {
  return {
    baseUrl: `https://${region}.api.blizzard.com`,
    profileNamespace: `profile-forever-${region}`,
    staticNamespace: `static-forever-${region}`
  };
}

function foreverCharacterSlug(name, surname) {
  const nameSlug = normalizeCharacterName(name);
  const surnameSlug = normalizeCharacterName(surname);
  return nameSlug && surnameSlug ? `${nameSlug}-${surnameSlug}` : "";
}

// Classic talent trees: the tree with the most points decides the role. Feral stays DAMAGE.
const FOREVER_TREE_ROLES = {
  Protection: "TANK",
  Holy: "HEALER",
  Discipline: "HEALER",
  Restoration: "HEALER"
};

function summarizeForeverTalents(data) {
  const groups = Array.isArray(data?.specialization_groups) ? data.specialization_groups : [];
  const active = groups.find((group) => group?.is_active) ?? groups[0];
  const trees = (Array.isArray(active?.specializations) ? active.specializations : [])
    .map((tree) => ({
      name: String(tree?.specialization_name ?? tree?.specialization?.name ?? "").trim(),
      points: Number(tree?.spent_points) || 0
    }))
    .filter((tree) => tree.name)
    .sort((left, right) => right.points - left.points);
  const top = trees[0];
  if (!top || top.points <= 0) return null;
  return { specialization: top.name, role: FOREVER_TREE_ROLES[top.name] ?? "DAMAGE", trees };
}

function getLastWeeklyResetAt(region, now = Date.now()) {
  return getSharedWeeklyResetAt(normalizeRegion(region), now);
}

function summarizeRaidLockouts(data, region, now = Date.now()) {
  const resetAt = getLastWeeklyResetAt(region, now);
  const raidLockouts = [];
  for (const expansion of data?.expansions || []) {
    for (const instanceEntry of expansion.instances || []) {
      const instance = normalizeCurrentMidnightRaid(instanceEntry.instance?.name || instanceEntry.name);
      if (!instance) continue;
      for (const mode of instanceEntry.modes || []) {
        const difficulty = normalizeTrackedRaidDifficulty(mode.difficulty?.name || mode.difficulty?.type);
        if (!difficulty) continue;
        const encounters = mode.progress?.encounters || mode.encounters || [];
        const bossDetails = encounters.map((encounter) => {
          const lastKillAt = Number(encounter.last_kill_timestamp || 0);
          return {
            id: Number(encounter.encounter?.id || encounter.id) || null,
            name: String(encounter.encounter?.name || encounter.name || "Boss"),
            killed: lastKillAt >= resetAt,
            lastKillAt,
            completedCount: Number(encounter.completed_count || 0)
          };
        });
        const recent = bossDetails.filter((encounter) => encounter.killed);
        if (recent.length === 0) continue;
        const total = Number(mode.progress?.total_count || encounters.length || recent.length);
        raidLockouts.push({
          instance: String(instance),
          difficulty: String(difficulty),
          killed: recent.length,
          total,
          bosses: recent.map((encounter) => encounter.name),
          bossDetails,
          lastKillAt: Math.max(...recent.map((encounter) => encounter.lastKillAt))
        });
      }
    }
  }
  const uniqueRaidLockouts = dedupeMidnightRaidLockouts(raidLockouts);
  uniqueRaidLockouts.sort((left, right) => right.lastKillAt - left.lastKillAt);
  return {
    lockoutStatus: uniqueRaidLockouts.length === 0
      ? "clear"
      : uniqueRaidLockouts.some((lockout) => lockout.total > 0 && lockout.killed >= lockout.total)
        ? "locked"
        : "partial",
    raidLockouts: uniqueRaidLockouts,
    lockoutUpdatedAt: now,
    resetAt
  };
}

function getRating(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const rating = Number(value?.rating);
  return Number.isFinite(rating) ? rating : null;
}

function summarizeMythicPlusProfile(data, now = Date.now()) {
  const currentPeriod = data?.current_period || data?.currentPeriod || {};
  const period = currentPeriod.period || {};
  const rawRuns = currentPeriod.best_runs || currentPeriod.bestRuns || [];
  const runs = (Array.isArray(rawRuns) ? rawRuns : []).flatMap((run) => {
    const dungeon = run?.dungeon || {};
    const dungeonName = String(dungeon.name || "").trim();
    const keystoneLevel = Number(run?.keystone_level ?? run?.keystoneLevel) || 0;
    if (!dungeonName || keystoneLevel <= 0) return [];
    const rawAffixes = run?.keystone_affixes || run?.keystoneAffixes || [];
    const affixes = (Array.isArray(rawAffixes) ? rawAffixes : []).flatMap((entry) => {
      const affix = entry?.keystone_affix || entry?.keystoneAffix || entry || {};
      const name = String(affix.name || "").trim();
      return name ? [{ id: Number(affix.id) || null, name }] : [];
    });
    return [{
      dungeonId: Number(dungeon.id) || null,
      dungeon: dungeonName,
      keystoneLevel: Math.floor(keystoneLevel),
      completedAt: Number(run.completed_timestamp ?? run.completedTimestamp) || 0,
      durationMs: Math.max(0, Math.floor(Number(run.duration) || 0)),
      timed: run.is_completed_within_time === true || run.isCompletedWithinTime === true,
      rating: getRating(run.mythic_rating || run.mythicRating),
      mapRating: getRating(run.map_rating || run.mapRating),
      affixes
    }];
  }).sort((left, right) => (
    right.keystoneLevel - left.keystoneLevel || right.completedAt - left.completedAt
  ));
  return {
    periodId: Number(period.id) || null,
    rating: getRating(data?.current_mythic_rating || data?.currentMythicRating),
    runs,
    updatedAt: now
  };
}

class BlizzardService {
  constructor(fetchImplementation = fetch, options = {}) {
    if (fetchImplementation && typeof fetchImplementation === "object") {
      options = fetchImplementation;
      fetchImplementation = fetch;
    }
    this.fetch = fetchImplementation;
    this.tokens = new Map();
    this.specializations = new Map();
    this.foreverItemLevels = new Map();
    this.itemIcons = new Map();
    this.itemIconRequests = new Map();
    this.itemIconCacheFile = options.itemIconCacheFile
      ? path.resolve(options.itemIconCacheFile)
      : null;
    this.itemIconCacheDirty = false;
    // Без таймаута один зависший запрос навсегда держал бы флаг running у планировщика Armory.
    this.requestTimeoutMs = Number(options.requestTimeoutMs) > 0 ? Number(options.requestTimeoutMs) : 15_000;
    this.loadItemIconCache();
  }

  loadItemIconCache() {
    if (!this.itemIconCacheFile) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.itemIconCacheFile, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      for (const [rawItemId, icon] of Object.entries(parsed)) {
        const itemId = Number(rawItemId);
        if (Number.isFinite(itemId) && typeof icon === "string" && icon.startsWith("http")) {
          this.itemIcons.set(itemId, icon);
        }
      }
    } catch (error) {
      if (error?.code !== "ENOENT") {
        console.warn(`[Armory] Failed to read item media cache: ${error.message || error}`);
      }
    }
  }

  persistItemIconCache() {
    if (!this.itemIconCacheFile || !this.itemIconCacheDirty) return;
    try {
      fs.mkdirSync(path.dirname(this.itemIconCacheFile), { recursive: true });
      const temporaryFile = `${this.itemIconCacheFile}.tmp`;
      const persistentIcons = Object.fromEntries(
        [...this.itemIcons].filter(([, icon]) => typeof icon === "string" && icon.startsWith("http"))
      );
      fs.writeFileSync(temporaryFile, JSON.stringify(persistentIcons), "utf8");
      fs.renameSync(temporaryFile, this.itemIconCacheFile);
      this.itemIconCacheDirty = false;
    } catch (error) {
      console.warn(`[Armory] Failed to persist item media cache: ${error.message || error}`);
    }
  }

  async getToken(config) {
    const region = normalizeRegion(config.region);
    const cacheKey = `${region}:${config.clientId}`;
    const cached = this.tokens.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    const response = await this.fetch(`https://${region}.battle.net/oauth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${credentials}`
      },
      body: new URLSearchParams({ grant_type: "client_credentials" }).toString(),
      signal: AbortSignal.timeout(this.requestTimeoutMs)
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Blizzard auth failed: ${response.status} ${text.slice(0, 500)}`);
    const data = JSON.parse(text || "{}");
    if (!data.access_token) throw new Error("Blizzard auth response did not contain an access token");
    this.tokens.set(cacheKey, {
      token: data.access_token,
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000
    });
    return data.access_token;
  }

  async fetchJson(url, token) {
    const response = await this.fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(this.requestTimeoutMs)
    });
    const text = await response.text();
    if (response.status === 404) return { status: 404 };
    if (!response.ok) return { status: response.status, error: text.slice(0, 500) };
    try {
      return { status: 200, data: JSON.parse(text) };
    } catch {
      return { status: 502, error: "Invalid JSON from Blizzard" };
    }
  }

  async getItemIcon(baseUrl, staticNamespace, itemId, token) {
    if (this.itemIcons.has(itemId)) return this.itemIcons.get(itemId);
    const pending = this.itemIconRequests.get(itemId);
    if (pending) return pending;

    const request = (async () => {
      try {
        const media = await this.fetchJson(
          `${baseUrl}/data/wow/media/item/${itemId}?namespace=${staticNamespace}&locale=en_US`,
          token
        );
        const icon = media.data?.assets?.find((asset) => asset.key === "icon")?.value || null;
        this.itemIcons.set(itemId, icon);
        if (icon) this.itemIconCacheDirty = true;
        return icon;
      } catch {
        this.itemIcons.set(itemId, null);
        return null;
      } finally {
        this.itemIconRequests.delete(itemId);
      }
    })();
    this.itemIconRequests.set(itemId, request);
    return request;
  }

  async getCharacterEquipment(config, realm, characterName, options = {}) {
    const region = normalizeRegion(config.region);
    const realmSlug = normalizeRealm(realm);
    const nameSlug = normalizeCharacterName(characterName);
    if (!realmSlug || !nameSlug) return { status: 400, error: "Realm and character name are required" };
    if (!isSafePathSegment(realmSlug) || !isSafePathSegment(nameSlug)) {
      return { status: 400, error: "Invalid realm or character name" };
    }

    const token = await this.getToken({ ...config, region });
    const { baseUrl, profileNamespace, staticNamespace } = regionEndpoints(region);
    const characterBaseUrl = `${baseUrl}/profile/wow/character/${encodeURIComponent(realmSlug)}/${encodeURIComponent(nameSlug)}`;
    const [equipment, encounters, mythicPlus] = await Promise.all([
      this.fetchJson(`${characterBaseUrl}/equipment?namespace=${profileNamespace}&locale=en_US`, token),
      this.fetchJson(`${characterBaseUrl}/encounters/raids?namespace=${profileNamespace}&locale=en_US`, token),
      this.fetchJson(`${characterBaseUrl}/mythic-keystone-profile?namespace=${profileNamespace}&locale=en_US`, token)
    ]);
    if (equipment.status !== 200) return equipment;

    const data = equipment.data;
    const equipped = data.equipped_items || data.equippedItems || [];
    const itemIds = [...new Set(
      equipped.map((item) => item.item?.id || item.itemId).filter(Boolean)
    )];
    await Promise.all(itemIds.map(async (itemId) => {
      await this.getItemIcon(baseUrl, staticNamespace, itemId, token);
    }));
    this.persistItemIconCache();
    for (const item of equipped) {
      const itemId = item.item?.id || item.itemId;
      const icon = this.itemIcons.get(itemId);
      if (icon) item.icon_url = icon;
    }

    if (encounters.status === 200) {
      const lockouts = summarizeRaidLockouts(encounters.data, region);
      data.lockout_status = lockouts.lockoutStatus;
      data.raid_lockouts = lockouts.raidLockouts;
      data.lockout_updated_at = lockouts.lockoutUpdatedAt;
      data.lockout_reset_at = lockouts.resetAt;
    }

    const refreshedAt = Date.now();
    data.armory_updated_at = refreshedAt;
    if (mythicPlus.status === 200) {
      data.mythic_plus_profile = summarizeMythicPlusProfile(mythicPlus.data, refreshedAt);
    } else if (mythicPlus.status === 404) {
      data.mythic_plus_profile = summarizeMythicPlusProfile({}, refreshedAt);
    }
    if (options.includeProfile !== false) try {
      const profile = await this.fetchJson(
        `${characterBaseUrl}?namespace=${profileNamespace}&locale=en_US`,
        token
      );
      if (profile.status === 200) {
        data.profile_updated_at = refreshedAt;
        const maximumItemLevel = Number(profile.data.average_item_level || profile.data.averageItemLevel) || 0;
        const characterLevel = Number(profile.data.level) || 0;
        const guildValue = profile.data.guild;
        const guildName = guildValue?.name || guildValue?.guild?.name;
        const lastLoginAt = Number(profile.data.last_login_timestamp || profile.data.lastLoginTimestamp) || 0;
        if (maximumItemLevel) data.profile_average_item_level = maximumItemLevel;
        if (characterLevel) data.character_level = characterLevel;
        if (guildName) data.guild_name = String(guildName);
        if (lastLoginAt) data.last_login_at = lastLoginAt;
        const classValue = profile.data.character_class || profile.data.characterClass ||
          profile.data.playable_class || profile.data.playableClass;
        let className = classValue?.name ?? classValue?.type;
        if (className && typeof className === "object") className = className.type ?? className.name;
        if (!className && classValue?.id != null) className = CLASS_BY_ID[classValue.id];
        if (className) data.character_class = String(className);

        const activeValue = profile.data.active_spec || profile.data.activeSpec ||
          profile.data.active_specialization?.specialization || profile.data.activeSpecialization?.specialization ||
          profile.data.active_specialization || profile.data.activeSpecialization;
        let specializationName = activeValue?.name ?? activeValue?.type;
        if (specializationName && typeof specializationName === "object") {
          specializationName = specializationName.name ?? specializationName.type;
        }
        const specializationId = Number(activeValue?.id || activeValue?.specialization?.id || 0) || null;
        if (specializationName) data.active_specialization = String(specializationName);
        if (specializationId) {
          data.active_specialization_id = specializationId;
          const cacheKey = `${region}:${specializationId}`;
          let specialization = this.specializations.get(cacheKey);
          if (!specialization) {
            const response = await this.fetchJson(
              `${baseUrl}/data/wow/playable-specialization/${specializationId}?namespace=${staticNamespace}&locale=en_US`,
              token
            );
            if (response.status === 200) {
              specialization = response.data;
              this.specializations.set(cacheKey, specialization);
            }
          }
          const specializationRole = specialization?.role?.type || specialization?.role?.name;
          if (specializationRole) data.active_specialization_role = String(specializationRole).toUpperCase();
        }
      }
    } catch {
      // Class enrichment is optional.
    }

    return { status: 200, data };
  }

  async getForeverItemLevel(baseUrl, staticNamespace, region, itemId, token) {
    const key = `${region}:${itemId}`;
    if (this.foreverItemLevels.has(key)) return this.foreverItemLevels.get(key);
    const response = await this.fetchJson(`${baseUrl}/data/wow/item/${itemId}?namespace=${staticNamespace}&locale=en_US`, token);
    const level = response.status === 200 ? Number(response.data?.level) || null : null;
    if (response.status === 200 || response.status === 404) this.foreverItemLevels.set(key, level);
    return level;
  }

  /** WoW: Forever character in the same raw shape as getCharacterEquipment, so shared parsing applies. */
  async getForeverCharacter(config, name, surname) {
    const region = normalizeRegion(config.region);
    const slug = foreverCharacterSlug(name, surname);
    if (!slug) return { status: 400, error: "Name and surname are required" };
    if (!isSafePathSegment(slug)) return { status: 400, error: "Invalid name or surname" };

    const token = await this.getToken({ ...config, region });
    const { baseUrl, profileNamespace, staticNamespace } = foreverEndpoints(region);
    const characterUrl = `${baseUrl}/profile/wow/character/${encodeURIComponent(slug)}`;
    const query = `namespace=${profileNamespace}&locale=en_US`;
    const [profile, equipment, talents] = await Promise.all([
      this.fetchJson(`${characterUrl}?${query}`, token),
      this.fetchJson(`${characterUrl}/equipment?${query}`, token),
      this.fetchJson(`${characterUrl}/specializations?${query}`, token)
    ]);
    // 404 also means the account hides its data from community sites (Privacy settings).
    if (profile.status !== 200) return profile;

    const data = equipment.status === 200 ? equipment.data : { equipped_items: [] };
    const equipped = Array.isArray(data.equipped_items) ? data.equipped_items : [];
    const itemIds = [...new Set(equipped.map((item) => item.item?.id).filter(Boolean))];
    await Promise.all(itemIds.map((itemId) => Promise.all([
      this.getItemIcon(baseUrl, staticNamespace, itemId, token),
      this.getForeverItemLevel(baseUrl, staticNamespace, region, itemId, token)
    ])));
    this.persistItemIconCache();
    for (const item of equipped) {
      const itemId = item.item?.id;
      const icon = this.itemIcons.get(itemId);
      if (icon) item.icon_url = icon;
      // Forever profiles stopped returning item levels after the Nov 24-25, 2026 maintenance.
      if (item.level == null) {
        const level = this.foreverItemLevels.get(`${region}:${itemId}`);
        if (level) item.level = { value: level };
      }
    }

    const refreshedAt = Date.now();
    const character = profile.data || {};
    data.armory_updated_at = refreshedAt;
    data.profile_updated_at = refreshedAt;
    if (Number(character.level)) data.character_level = Number(character.level);
    if (character.guild?.name) data.guild_name = String(character.guild.name);
    if (Number(character.last_login_timestamp)) data.last_login_at = Number(character.last_login_timestamp);
    const className = character.character_class?.name ?? CLASS_BY_ID[character.character_class?.id];
    if (className) data.character_class = String(className);
    const summary = talents.status === 200 ? summarizeForeverTalents(talents.data) : null;
    if (summary) {
      data.active_specialization = summary.specialization;
      data.active_specialization_role = summary.role;
    }
    data.forever = {
      name: character.name ?? name,
      surname: character.surname ?? surname,
      ruleset: character.ruleset?.name ?? null,
      faction: character.faction?.name ?? null,
      race: character.race?.name ?? null,
      guildSlug: character.guild?.slug ?? null,
      talentTrees: summary?.trees ?? []
    };
    return { status: 200, data };
  }

  async getForeverGuildRoster(config, guildName) {
    const region = normalizeRegion(config.region);
    const slug = normalizeBlizzardGuildSlug(guildName);
    if (!slug) return { status: 400, error: "Guild name is required" };
    if (!isSafePathSegment(slug)) return { status: 400, error: "Invalid guild name" };
    const token = await this.getToken({ ...config, region });
    const { baseUrl, profileNamespace } = foreverEndpoints(region);
    const response = await this.fetchJson(
      `${baseUrl}/data/wow/guild/${encodeURIComponent(slug)}/roster?namespace=${profileNamespace}&locale=en_US`,
      token
    );
    if (response.status !== 200) return response;
    const guild = response.data?.guild || {};
    const members = (Array.isArray(response.data?.members) ? response.data.members : [])
      .map((member) => {
        const character = member?.character || {};
        return {
          name: String(character.name || "").trim(),
          surname: String(character.surname || "").trim(),
          level: Number(character.level) || null,
          className: CLASS_BY_ID[character.playable_class?.id] || "",
          rank: Number.isFinite(Number(member?.rank)) ? Number(member.rank) : null
        };
      })
      .filter((member) => member.name);
    return {
      status: 200,
      data: {
        guild: { name: String(guild.name || guildName), slug: guild.slug || slug, faction: guild.faction?.type ?? null },
        members
      }
    };
  }
}

module.exports = {
  BlizzardService,
  foreverCharacterSlug,
  summarizeForeverTalents,
  getLastWeeklyResetAt,
  normalizeCharacterName,
  normalizeRealm,
  normalizeRegion,
  summarizeMythicPlusProfile,
  summarizeRaidLockouts
};
