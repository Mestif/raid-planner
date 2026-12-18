const fs = require("node:fs");

const DISCORD_EMBED_COLOR = 0x5865f2;
const DISCORD_FIELD_VALUE_LIMIT = 1024;
const DISCORD_TITLE_LIMIT = 256;
const DISCORD_WEBHOOK_TIMEOUT_MS = 10_000;
const LEGACY_LOOT_SEASON_ID = "midnight-s1";

const ROLE_GROUPS = [
  { key: "tanks", label: "Танки" },
  { key: "damagers", label: "Бойцы" },
  { key: "healers", label: "Лекари" }
];

const CLASS_MARKERS = {
  Warrior: "🟫",
  Paladin: "🩷",
  Hunter: "🟩",
  Rogue: "🟨",
  Priest: "⬜",
  "Death Knight": "🟥",
  Shaman: "🟦",
  Mage: "🔷",
  Warlock: "🟪",
  Monk: "🟢",
  Druid: "🟧",
  "Demon Hunter": "🟣",
  Evoker: "🔹"
};

function readDiscordWebhookUrl(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8").trim();
}

function validateDiscordWebhookUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase();
    const isDiscordHost = host === "discord.com" || host === "discordapp.com";
    return url.protocol === "https:" && isDiscordHost && /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

function escapeDiscordMarkdown(value) {
  return String(value || "")
    .replace(/[\\`*_{}\[\]()#+\-.!|>~]/g, "\\$&")
    .replace(/@/g, "＠")
    .trim();
}

function truncate(value, limit) {
  const text = String(value || "");
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

function splitDiscordFieldLines(lines, limit = DISCORD_FIELD_VALUE_LIMIT) {
  const chunks = [];
  let current = "";
  for (const sourceLine of lines) {
    const line = truncate(sourceLine, limit);
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= limit) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    current = line;
  }
  if (current) chunks.push(current);
  return chunks;
}

function classMarker(player) {
  return CLASS_MARKERS[player.class] || "▫️";
}

function playerPriority(player) {
  if (Number.isInteger(player.lootPriority) && player.lootPriority >= 1 && player.lootPriority <= 8) {
    return player.lootPriority;
  }
  if (typeof player.tierToken === "string" && /^[MVDZ][1-8]$/.test(player.tierToken)) {
    return Number(player.tierToken.slice(1));
  }
  return null;
}

function playerPriorityLabel(player) {
  if (typeof player.tierToken === "string" && /^[MVDZ][1-8]$/.test(player.tierToken)) {
    return player.tierToken;
  }
  const priority = playerPriority(player);
  return priority == null ? "" : `P${priority}`;
}

function isGearedForSeason(player, seasonId) {
  const explicitProgress = player.seasonProgress?.[seasonId];
  if (explicitProgress) return explicitProgress.isGeared === true;
  return seasonId === LEGACY_LOOT_SEASON_ID && player.isGeared === true;
}

function gearingDescription(players, board, seasonId) {
  const priorityLimit = Number.isInteger(board.lootPriorityLimit) &&
    board.lootPriorityLimit >= 1 && board.lootPriorityLimit <= 8
    ? board.lootPriorityLimit
    : 1;
  const gearingPlayers = players
    .map((player, position) => ({ player, position, priority: playerPriority(player) }))
    .filter(({ player, priority }) => priority != null && priority <= priorityLimit && !isGearedForSeason(player, seasonId))
    .sort((left, right) => left.priority - right.priority || left.position - right.position)
    .map(({ player }) => player);
  const wave = priorityLimit === 1 ? "P1" : `P1–P${priorityLimit}`;
  const heading = `🎯 **ОДЕВАЮТСЯ · ${gearingPlayers.length}**  ·  волна ${wave}`;
  if (gearingPlayers.length === 0) return `${heading}\n— никто`;
  const lines = gearingPlayers.map((player) => {
    const priority = playerPriorityLabel(player);
    return `${classMarker(player)} **${escapeDiscordMarkdown(player.name || "Без имени")}**${priority ? ` · \`${priority}\`` : ""}`;
  });
  return `${heading}\n${lines.join("\n")}`;
}

function formatPlayerLine(player, accountName, index) {
  const parts = [`${classMarker(player)} ${String(index + 1).padStart(2, "0")}. **${escapeDiscordMarkdown(player.name || "Без имени")}**`];
  if (accountName) parts.push(escapeDiscordMarkdown(accountName));
  if (player.class) parts.push(escapeDiscordMarkdown(player.class));
  if (typeof player.tierToken === "string" && /^[MVDZ][1-8]$/.test(player.tierToken)) {
    parts.push(`\`${player.tierToken}\``);
  }
  return parts.join(" · ");
}

function buildRoleFields(raid, playersById, accountsById) {
  const fields = [];
  for (const role of ROLE_GROUPS) {
    const players = (Array.isArray(raid[role.key]) ? raid[role.key] : [])
      .map((playerId) => playersById.get(playerId))
      .filter(Boolean);
    const lines = players.length > 0
      ? players.map((player, index) => formatPlayerLine(player, accountsById.get(player.accountId), index))
      : ["—"];
    const chunks = splitDiscordFieldLines(lines);
    chunks.forEach((value, index) => {
      const suffix = chunks.length > 1 ? ` · ${index + 1}/${chunks.length}` : "";
      fields.push({
        name: `${role.label} · ${players.length}${suffix}`,
        value,
        inline: false
      });
    });
  }
  return fields;
}

function buildDiscordRaidPayload({ state, board, raid, seasonId = LEGACY_LOOT_SEASON_ID, actorName, now = new Date() }) {
  const playersById = new Map((state.players || []).map((player) => [player.id, player]));
  const accountsById = new Map((state.accounts || []).map((account) => [account.id, account.nickname || ""]));
  const assignedIds = [...(raid.tanks || []), ...(raid.damagers || []), ...(raid.healers || [])]
    .filter((playerId) => playersById.has(playerId));
  const uniquePlayers = [...new Set(assignedIds)].map((playerId) => playersById.get(playerId)).filter(Boolean);
  const itemLevels = uniquePlayers
    .map((player) => player.averageItemLevel)
    .filter((value) => Number.isFinite(value) && value > 0);
  const averageItemLevel = itemLevels.length > 0
    ? Math.round(itemLevels.reduce((sum, value) => sum + value, 0) / itemLevels.length)
    : null;
  const groupLabel = board.kind === "party" ? "5-player группа" : "Рейдовый состав";
  const summary = [`**${uniquePlayers.length} персонажей**`];
  if (averageItemLevel !== null) summary.push(`средний ilvl **${averageItemLevel}**`);

  return {
    username: "WOW Raid Planner",
    allowed_mentions: { parse: [] },
    embeds: [{
      title: truncate(`${escapeDiscordMarkdown(board.name)} · ${escapeDiscordMarkdown(raid.name)}`, DISCORD_TITLE_LIMIT),
      description: `${gearingDescription(uniquePlayers, board, seasonId)}\n\n${groupLabel}\n${summary.join(" · ")}`,
      color: DISCORD_EMBED_COLOR,
      fields: buildRoleFields(raid, playersById, accountsById),
      footer: { text: truncate(`Опубликовал: ${actorName || "admin"}`, 2048) },
      timestamp: now.toISOString()
    }]
  };
}

async function executeDiscordWebhook(webhookUrl, payload, options = {}) {
  if (!validateDiscordWebhookUrl(webhookUrl)) throw new Error("Discord webhook URL is invalid");
  const fetchImplementation = options.fetchImplementation || fetch;
  const url = new URL(webhookUrl);
  url.searchParams.set("wait", "true");
  const response = await fetchImplementation(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: options.signal || AbortSignal.timeout(DISCORD_WEBHOOK_TIMEOUT_MS)
  });
  if (!response.ok) {
    const details = truncate(await response.text().catch(() => ""), 300);
    throw new Error(`Discord returned ${response.status}${details ? `: ${details}` : ""}`);
  }
  return response;
}

module.exports = {
  DISCORD_FIELD_VALUE_LIMIT,
  buildDiscordRaidPayload,
  executeDiscordWebhook,
  readDiscordWebhookUrl,
  splitDiscordFieldLines,
  validateDiscordWebhookUrl
};
