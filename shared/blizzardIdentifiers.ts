const REALM_FIXES: Record<string, string> = {
  howlingfjord: "howling-fjord",
  "ревущий-фьорд": "howling-fjord",
  "ревущийфьорд": "howling-fjord",
  "twisitng-nether": "twisting-nether",
  twisitng: "twisting",
  sivermoon: "silvermoon"
};

function normalizeUnicode(value: unknown): string {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
}

export function normalizeBlizzardRealmSlug(value: unknown): string {
  const normalized = normalizeUnicode(value)
    .replace(/['\u2019]/g, "")
    .toLowerCase()
    .replace(/[\s\u2010-\u2015_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return REALM_FIXES[normalized] ?? normalized;
}

export function normalizeBlizzardCharacterSlug(value: unknown): string {
  return normalizeUnicode(value)
    .toLowerCase()
    .replace(/\s+/g, "-");
}

export function normalizeBlizzardCharacterDisplayName(value: unknown): string {
  return normalizeUnicode(value).replace(/\s+/g, " ");
}

/** Guild slug as used by the Blizzard API ("Hellfire Geeks" → "hellfire-geeks"). */
export function normalizeBlizzardGuildSlug(value: unknown): string {
  return normalizeUnicode(value)
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[\s‐-―_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}
