const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DISCORD_FIELD_VALUE_LIMIT,
  buildDiscordRaidPayload,
  executeDiscordWebhook,
  splitDiscordFieldLines,
  validateDiscordWebhookUrl
} = require("../server/discordWebhook");

test("Discord raid payload lists roles vertically and suppresses mentions", () => {
  const payload = buildDiscordRaidPayload({
    state: {
      accounts: [
        { id: "a1", nickname: "Main Raider" },
        { id: "a2", nickname: "@everyone" }
      ],
      players: [
        { id: "tank", accountId: "a1", name: "Shield", class: "Warrior", tierToken: "M1", averageItemLevel: 300, isGeared: false },
        { id: "heal", accountId: "a2", name: "Light", class: "Priest", tierToken: "V2", averageItemLevel: 290, isGeared: false },
        { id: "dps", accountId: "a1", name: "Arrow", class: "Hunter", tierToken: null, averageItemLevel: 295, isGeared: false }
      ]
    },
    board: { id: "board", name: "Heroic Splits", kind: "raid", lootPriorityLimit: 1 },
    raid: { id: "raid", name: "Raid 3", tanks: ["tank"], healers: ["heal"], damagers: ["dps"] },
    actorName: "admin",
    now: new Date("2026-08-09T12:00:00.000Z")
  });

  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(payload.embeds.length, 1);
  assert.equal(payload.embeds[0].title, "Heroic Splits · Raid 3");
  assert.match(payload.embeds[0].description, /3 персонажей/);
  assert.match(payload.embeds[0].description, /средний ilvl \*\*295\*\*/);
  assert.match(payload.embeds[0].description, /ОДЕВАЮТСЯ · 1/);
  assert.match(payload.embeds[0].description, /Shield/);
  assert.doesNotMatch(payload.embeds[0].description, /Light/);
  assert.deepEqual(payload.embeds[0].fields.map((field) => field.name), [
    "Танки · 1",
    "Бойцы · 1",
    "Лекари · 1"
  ]);
  assert.match(payload.embeds[0].fields[0].value, /Shield.*Main Raider.*Warrior.*M1/);
  assert.doesNotMatch(payload.embeds[0].fields[2].value, /@everyone/);
  assert.equal(payload.embeds[0].fields.every((field) => field.inline === false), true);
  assert.equal(payload.embeds[0].timestamp, "2026-08-09T12:00:00.000Z");
});

test("Discord gearing header respects board wave and selected season progress", () => {
  const payload = buildDiscordRaidPayload({
    state: {
      accounts: [{ id: "a1", nickname: "Owner" }],
      players: [
        { id: "p1", accountId: "a1", name: "Main", class: "Mage", tierToken: "V1", isGeared: true, seasonProgress: {} },
        { id: "p2", accountId: "a1", name: "Alt", class: "Druid", tierToken: "D2", isGeared: false, seasonProgress: { "midnight-s2": { isGeared: true } } },
        { id: "p3", accountId: "a1", name: "Third", class: "Rogue", tierToken: "Z3", isGeared: false, seasonProgress: {} }
      ]
    },
    board: { id: "board", name: "Season 2", kind: "raid", lootPriorityLimit: 2 },
    raid: { id: "raid", name: "Raid 1", tanks: [], damagers: ["p1", "p2", "p3"], healers: [] },
    seasonId: "midnight-s2",
    actorName: "admin"
  });

  const description = payload.embeds[0].description;
  assert.match(description, /ОДЕВАЮТСЯ · 1/);
  assert.match(description, /Main/);
  assert.doesNotMatch(description, /\*\*Alt\*\*/);
  assert.doesNotMatch(description, /\*\*Third\*\*/);
});

test("Discord fields split without exceeding the API value limit", () => {
  const lines = Array.from({ length: 80 }, (_, index) => `${index}. ${"x".repeat(40)}`);
  const chunks = splitDiscordFieldLines(lines);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.every((chunk) => chunk.length <= DISCORD_FIELD_VALUE_LIMIT), true);
});

test("Discord webhook execution uses wait confirmation and rejects unrelated URLs", async () => {
  assert.equal(validateDiscordWebhookUrl("https://discord.com/api/webhooks/123/token-value"), true);
  assert.equal(validateDiscordWebhookUrl("https://example.com/api/webhooks/123/token-value"), false);

  let request;
  await executeDiscordWebhook(
    "https://discord.com/api/webhooks/123/token-value",
    { embeds: [{ title: "Raid" }] },
    {
      signal: AbortSignal.timeout(1000),
      fetchImplementation: async (url, options) => {
        request = { url: String(url), options };
        return new Response("{}", { status: 200 });
      }
    }
  );

  assert.match(request.url, /\?wait=true$/);
  assert.equal(request.options.method, "POST");
  assert.deepEqual(JSON.parse(request.options.body), { embeds: [{ title: "Raid" }] });
});
