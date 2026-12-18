import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_NEWS = "https://www.wowhead.com/news/class-guides-now-updated-for-midnight-season-2-382415";
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_FILE = path.join(PROJECT_ROOT, "shared", "midnightSeason2BisSource.generated.ts");
const LOOT_SOURCE_FILE = path.join(PROJECT_ROOT, "shared", "midnightSeason2LootSource.generated.ts");
const WOWHEAD_ORIGIN = "https://www.wowhead.com";
const EXPECTED_GUIDE_COUNT = 40;
const SEASON_2_RAID_TRINKET_IDS = new Set([
  270160, 270161, 270162, 270163, 270164,
  270165, 270166, 270167, 270168, 270169,
  270170, 270171, 270173, 270174, 270175
]);

const CLASS_NAMES = {
  "death-knight": "Death Knight",
  "demon-hunter": "Demon Hunter",
  druid: "Druid",
  evoker: "Evoker",
  hunter: "Hunter",
  mage: "Mage",
  monk: "Monk",
  paladin: "Paladin",
  priest: "Priest",
  rogue: "Rogue",
  shaman: "Shaman",
  warlock: "Warlock",
  warrior: "Warrior"
};

const SPECIALIZATION_NAMES = {
  "beast-mastery": "Beast Mastery"
};

function titleCaseSlug(slug) {
  return slug.split("-").map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(" ");
}

function decodeQuotedArgument(source, quoteIndex) {
  const quote = source[quoteIndex];
  let endIndex = quoteIndex + 1;
  for (; endIndex < source.length; endIndex += 1) {
    if (source[endIndex] === "\\") {
      endIndex += 1;
      continue;
    }
    if (source[endIndex] === quote) break;
  }
  if (endIndex >= source.length) throw new Error("Unterminated Wowhead markup string");
  const literal = source.slice(quoteIndex, endIndex + 1);
  if (quote === "\"") return JSON.parse(literal);

  let value = "";
  for (let index = quoteIndex + 1; index < endIndex; index += 1) {
    const character = source[index];
    if (character !== "\\") {
      value += character;
      continue;
    }
    const escaped = source[index + 1];
    index += 1;
    if (escaped === "n") value += "\n";
    else if (escaped === "r") value += "\r";
    else if (escaped === "t") value += "\t";
    else value += escaped;
  }
  return value;
}

function guideMarkup(html) {
  const marker = "WH.markup.printHtml(";
  const candidates = [];
  let markerIndex = 0;
  while ((markerIndex = html.indexOf(marker, markerIndex)) >= 0) {
    let argumentIndex = markerIndex + marker.length;
    while (/\s/.test(html[argumentIndex] ?? "")) argumentIndex += 1;
    if (html[argumentIndex] === "\"" || html[argumentIndex] === "'") {
      candidates.push(decodeQuotedArgument(html, argumentIndex));
    }
    markerIndex += marker.length;
  }
  const matching = candidates.filter((value) => /Trinket Tier List/i.test(value));
  if (matching.length === 0) throw new Error("Trinket Tier List markup was not found");
  return matching.sort((left, right) => right.length - left.length)[0];
}

function stripMarkup(value) {
  return value.replace(/\[[^\]]+\]/g, "").trim();
}

function raidTrinketTiers(markup) {
  const tiers = { s: new Set(), a: new Set() };
  for (const tierMatch of markup.matchAll(/\[tier\]([\s\S]*?)\[\/tier\]/gi)) {
    const tierBody = tierMatch[1];
    const labelMatch = tierBody.match(/\[tier-label[^\]]*\]([\s\S]*?)\[\/tier-label\]/i);
    const label = stripMarkup(labelMatch?.[1] ?? "").toUpperCase();
    const target = label.startsWith("S") ? tiers.s : label.startsWith("A") ? tiers.a : null;
    if (!target) continue;

    const contentMatch = tierBody.match(/\[tier-content[^\]]*\]([\s\S]*?)\[\/tier-content\]/i);
    const content = contentMatch?.[1] ?? "";
    for (const itemMatch of content.matchAll(/\[icon-badge=(\d+)([^\]]*)\]/gi)) {
      const wowItemId = Number(itemMatch[1]);
      const attributes = itemMatch[2];
      if (/\bdisplay-options=raid\b/i.test(attributes) && SEASON_2_RAID_TRINKET_IDS.has(wowItemId)) {
        target.add(wowItemId);
      }
    }
  }
  for (const wowItemId of tiers.s) tiers.a.delete(wowItemId);
  return { s: [...tiers.s].sort((left, right) => left - right), a: [...tiers.a].sort((left, right) => left - right) };
}

function itemIds(markup, raidItemIds) {
  const ids = [...markup.matchAll(/\[(?:item|icon-badge)=(\d+)/gi)]
    .map((match) => Number(match[1]))
    .filter((wowItemId) => raidItemIds.has(wowItemId));
  return [...new Set(ids)].sort((left, right) => left - right);
}

function overallBisItems(markup, raidItemIds) {
  const overallTab = markup.match(/\[tab[^\]]*\bname=(?:"Overall BiS"|'Overall BiS'|Overall BiS)[^\]]*\]/i);
  if (overallTab?.index != null) {
    const start = overallTab.index + overallTab[0].length;
    const end = markup.indexOf("[/tab]", start);
    if (end >= 0) return itemIds(markup.slice(start, end), raidItemIds);
  }

  const bisTabs = markup.search(/\[tabs[^\]]*\bname=bis_items\b[^\]]*\]/i);
  if (bisTabs >= 0) {
    const tabStart = markup.indexOf("[tab", bisTabs + 1);
    const tabBody = tabStart >= 0 ? markup.indexOf("]", tabStart) + 1 : -1;
    const tabEnd = tabBody > 0 ? markup.indexOf("[/tab]", tabBody) : -1;
    if (tabEnd >= 0) return itemIds(markup.slice(tabBody, tabEnd), raidItemIds);
  }

  const heading = markup.search(/Best(?:-in-Slot| in Slot).*?Gear/i);
  if (heading < 0) return [];
  const tableEnd = markup.indexOf("[/table]", heading);
  return tableEnd >= 0 ? itemIds(markup.slice(heading, tableEnd), raidItemIds) : [];
}

function raidTargetItems(markup, raidItemIds) {
  const heading = markup.search(/Best (?:Gear from Raids|Raid Items)/i);
  if (heading < 0) return [];
  const nextHeading = markup.indexOf("[h2", heading + 1);
  return itemIds(markup.slice(heading, nextHeading >= 0 ? nextHeading : markup.length), raidItemIds);
}

function guidePaths(newsHtml) {
  const normalized = newsHtml.replaceAll("\\/", "/");
  const paths = [...normalized.matchAll(/guide\/classes\/([a-z-]+)\/([a-z-]+)\/bis-gear/g)]
    .map((match) => ({ classSlug: match[1], specializationSlug: match[2] }));
  return [...new Map(paths.map((entry) => [`${entry.classSlug}/${entry.specializationSlug}`, entry])).values()];
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "WoWRaidPlanner/1.0 (Season 2 BiS catalog sync)"
    }
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.text();
}

function generatedModule(metadata, guides) {
  return `/* Generated by scripts/sync-midnight-s2-bis.mjs. Do not edit manually. */\n`
    + `export const MIDNIGHT_SEASON_2_BIS_SOURCE_META = ${JSON.stringify(metadata, null, 2)} as const;\n\n`
    + `export const MIDNIGHT_SEASON_2_WOWHEAD_BIS_GUIDES = ${JSON.stringify(guides, null, 2)} as const;\n\n`
    + `export const MIDNIGHT_SEASON_2_WOWHEAD_TRINKET_TIERS = MIDNIGHT_SEASON_2_WOWHEAD_BIS_GUIDES;\n`;
}

async function main() {
  const lootSource = await readFile(LOOT_SOURCE_FILE, "utf8");
  const raidItemIds = new Set([...lootSource.matchAll(/"id":\s*(\d+),\s*\n\s*"name":/g)].map((match) => Number(match[1])));
  const newsHtml = await fetchText(SOURCE_NEWS);
  const guides = guidePaths(newsHtml);
  if (guides.length !== EXPECTED_GUIDE_COUNT) {
    throw new Error(`Expected ${EXPECTED_GUIDE_COUNT} specialization guides, received ${guides.length}`);
  }

  const importedGuides = [];
  for (const guide of guides) {
    const className = CLASS_NAMES[guide.classSlug];
    if (!className) throw new Error(`Unknown class slug: ${guide.classSlug}`);
    const specialization = SPECIALIZATION_NAMES[guide.specializationSlug] ?? titleCaseSlug(guide.specializationSlug);
    const url = `${WOWHEAD_ORIGIN}/guide/classes/${guide.classSlug}/${guide.specializationSlug}/bis-gear`;
    const markup = guideMarkup(await fetchText(url));
    const tiers = raidTrinketTiers(markup);
    const overallBis = overallBisItems(markup, raidItemIds);
    const raidTargets = raidTargetItems(markup, raidItemIds).filter((wowItemId) => !overallBis.includes(wowItemId));
    if (tiers.s.length + tiers.a.length === 0) {
      throw new Error(`No Season 2 raid trinkets found for ${className} ${specialization}`);
    }
    importedGuides.push({
      className,
      classSlug: guide.classSlug,
      specialization,
      specializationSlug: guide.specializationSlug,
      url,
      overallBis,
      raidTargets,
      ...tiers
    });
    console.log(`${className} ${specialization}: BiS=${overallBis.join(",") || "-"} raid=${raidTargets.join(",") || "-"} S=${tiers.s.join(",") || "-"} A=${tiers.a.join(",") || "-"}`);
  }

  const dateModified = newsHtml.match(/dateModified["']?:["']([^"']+)/)?.[1] ?? null;
  const metadata = {
    sourceNews: SOURCE_NEWS,
    sourceModifiedAt: dateModified,
    importedAt: new Date().toISOString(),
    guideCount: importedGuides.length,
    ruleCount: importedGuides.reduce((total, guide) => total + new Set([
      ...guide.overallBis,
      ...guide.raidTargets,
      ...guide.s,
      ...guide.a
    ]).size, 0),
    trinketRuleCount: importedGuides.reduce((total, guide) => total + new Set([...guide.s, ...guide.a]).size, 0),
    rankMapping: { overallBis: 1, raidTarget: 2, S: 1, A: 2 }
  };
  await writeFile(OUTPUT_FILE, generatedModule(metadata, importedGuides), "utf8");
  console.log(JSON.stringify({ output: OUTPUT_FILE, metadata }, null, 2));
}

await main();
