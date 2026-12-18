import {
  LOOT_CATALOG_SCHEMA_VERSION,
  type CatalogArmorType,
  type CatalogBisRule,
  type CatalogBoss,
  type CatalogItemKind,
  type CatalogLootItem,
  type CatalogLootProfile,
  type CatalogSlot,
  type SeasonLootCatalog
} from "./lootCatalog";
import {
  MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS,
  MIDNIGHT_SEASON_2_LOOT_SOURCE_META
} from "./midnightSeason2LootSource.generated";
import {
  MIDNIGHT_SEASON_2_BIS_SOURCE_META,
  MIDNIGHT_SEASON_2_WOWHEAD_BIS_GUIDES
} from "./midnightSeason2BisSource.generated";

export const MIDNIGHT_SEASON_2_CATALOG_ID = "midnight-s2";
export const MIDNIGHT_SEASON_2_CATALOG_VERSION = "2026-08-23.live.6";

export const MIDNIGHT_SEASON_2_SOURCES = [
  {
    label: "The Venomous Abyss raid overview",
    url: "https://www.wowhead.com/guide/midnight/raids/the-venomous-abyss-overview-location-rewards-bosses"
  },
  {
    label: "Patch 12.1 Dungeon Journal",
    url: "https://www.wowhead.com/news/preview-the-patch-12-1-dungeon-journal-raid-lair-and-dungeons-381960"
  },
  {
    label: "Midnight Season 2 special-effect gear and trinkets",
    url: "https://www.wowhead.com/news/special-effect-gear-and-trinkets-in-midnight-season-2-381991"
  },
  {
    label: "Nymrissa Wavecaller and The Tidebound Grotto",
    url: "https://www.wowhead.com/guide/midnight/nymrissa-wavecaller-tidebound-grotto-lair-boss-strategy-rewards"
  },
  {
    label: "WoW Loot Table · Midnight Season 2",
    url: MIDNIGHT_SEASON_2_LOOT_SOURCE_META.sourcePage
  },
  {
    label: "Wowhead class guides · Midnight Season 2",
    url: MIDNIGHT_SEASON_2_BIS_SOURCE_META.sourceNews
  }
] as const;

export const MIDNIGHT_SEASON_2_READINESS = {
  status: "live",
  verifiedAt: "2026-08-18",
  raidItems: 123,
  upstreamRaidItems: MIDNIGHT_SEASON_2_LOOT_SOURCE_META.raidItemCount,
  upstreamLastUpdated: MIDNIGHT_SEASON_2_LOOT_SOURCE_META.upstreamLastUpdated,
  bisGuideCount: MIDNIGHT_SEASON_2_BIS_SOURCE_META.guideCount,
  bisRuleCount: MIDNIGHT_SEASON_2_BIS_SOURCE_META.ruleCount,
  bisSourceModifiedAt: MIDNIGHT_SEASON_2_BIS_SOURCE_META.sourceModifiedAt,
  missing: []
} as const;

/** Equippable five-piece class sets from Wowhead item sets 2055-2067. */
export const MIDNIGHT_SEASON_2_TIER_ITEM_IDS = [
  271477, 271475, 271474, 271473, 271472,
  271540, 271538, 271537, 271536, 271535,
  271531, 271529, 271528, 271527, 271526,
  271504, 271502, 271501, 271500, 271499,
  271495, 271493, 271492, 271491, 271490,
  271567, 271565, 271564, 271563, 271562,
  271522, 271520, 271519, 271518, 271517,
  271468, 271466, 271465, 271464, 271463,
  271556, 271555, 271554, 271558, 271553,
  271513, 271511, 271510, 271509, 271508,
  271486, 271484, 271483, 271482, 271481,
  271547, 271546, 271545, 271549, 271544,
  271459, 271457, 271456, 271455, 271454
] as const;

const VENOMOUS_ABYSS_INSTANCE = "The Venomous Abyss";
const TIDEBOUND_GROTTO_INSTANCE = "The Tidebound Grotto";
const ALL_PROFILES: CatalogLootProfile[] = ["tank", "melee", "caster", "ranged", "healer"];
const INT_PROFILES: CatalogLootProfile[] = ["caster", "healer"];
const PHYSICAL_PROFILES: CatalogLootProfile[] = ["tank", "melee", "ranged"];
const DAMAGE_PROFILES: CatalogLootProfile[] = ["melee", "caster", "ranged"];

interface PreviewSourceItem {
  readonly id: number;
  readonly icon?: string;
  readonly weaponType?: string;
  readonly specs?: readonly number[];
  readonly specificRoles?: readonly string[];
  readonly stats?: {
    readonly raw?: readonly { readonly id?: number }[];
  };
}

const SOURCE_ITEM_BY_WOW_ID = new Map<number, PreviewSourceItem>(
  (MIDNIGHT_SEASON_2_LOOT_SOURCE_ITEMS as readonly PreviewSourceItem[]).map((sourceItem) => [sourceItem.id, sourceItem])
);

const TANK_SPECIALIZATION_IDS = new Set([66, 73, 104, 250, 268, 581]);
const HEALER_SPECIALIZATION_IDS = new Set([65, 105, 256, 257, 264, 270, 1468]);

function specializationRole(specializationId: number): "tank" | "healer" | "dps" {
  if (TANK_SPECIALIZATION_IDS.has(specializationId)) return "tank";
  if (HEALER_SPECIALIZATION_IDS.has(specializationId)) return "healer";
  return "dps";
}

const SPECIALIZATION_BY_ID: Readonly<Record<number, { name: string; profile: CatalogLootProfile }>> = {
  62: { name: "Arcane", profile: "caster" },
  63: { name: "Fire", profile: "caster" },
  64: { name: "Frost", profile: "caster" },
  65: { name: "Holy", profile: "healer" },
  66: { name: "Protection", profile: "tank" },
  70: { name: "Retribution", profile: "melee" },
  71: { name: "Arms", profile: "melee" },
  72: { name: "Fury", profile: "melee" },
  73: { name: "Protection", profile: "tank" },
  102: { name: "Balance", profile: "caster" },
  103: { name: "Feral", profile: "melee" },
  104: { name: "Guardian", profile: "tank" },
  105: { name: "Restoration", profile: "healer" },
  250: { name: "Blood", profile: "tank" },
  251: { name: "Frost", profile: "melee" },
  252: { name: "Unholy", profile: "melee" },
  253: { name: "Beast Mastery", profile: "ranged" },
  254: { name: "Marksmanship", profile: "ranged" },
  255: { name: "Survival", profile: "melee" },
  256: { name: "Discipline", profile: "healer" },
  257: { name: "Holy", profile: "healer" },
  258: { name: "Shadow", profile: "caster" },
  259: { name: "Assassination", profile: "melee" },
  260: { name: "Outlaw", profile: "melee" },
  261: { name: "Subtlety", profile: "melee" },
  262: { name: "Elemental", profile: "caster" },
  263: { name: "Enhancement", profile: "melee" },
  264: { name: "Restoration", profile: "healer" },
  265: { name: "Affliction", profile: "caster" },
  266: { name: "Demonology", profile: "caster" },
  267: { name: "Destruction", profile: "caster" },
  268: { name: "Brewmaster", profile: "tank" },
  269: { name: "Windwalker", profile: "melee" },
  270: { name: "Mistweaver", profile: "healer" },
  577: { name: "Havoc", profile: "melee" },
  581: { name: "Vengeance", profile: "tank" },
  1467: { name: "Devastation", profile: "caster" },
  1468: { name: "Preservation", profile: "healer" },
  1473: { name: "Augmentation", profile: "caster" },
  1480: { name: "Devourer", profile: "caster" }
};

function sourceEnrichment(wowItemId: number): Partial<CatalogLootItem> {
  const sourceItem = SOURCE_ITEM_BY_WOW_ID.get(wowItemId);
  if (!sourceItem) return {};
  const intendedRoles = new Set(sourceItem.specificRoles ?? []);
  const specializations = (sourceItem.specs ?? [])
    .filter((specializationId) => intendedRoles.size === 0 || intendedRoles.has(specializationRole(specializationId)))
    .flatMap((specializationId) => SPECIALIZATION_BY_ID[specializationId] ? [SPECIALIZATION_BY_ID[specializationId]] : []);
  const profiles = [...new Set(specializations.map((specialization) => specialization.profile))];
  const eligibleSpecializations = [...new Set(specializations.map((specialization) => specialization.name))];
  const statIds = new Set((sourceItem.stats?.raw ?? []).map((stat) => stat.id));
  const primaryStats = [
    ...(statIds.has(3) || statIds.has(72) || statIds.has(73) ? ["Agility" as const] : []),
    ...(statIds.has(4) || statIds.has(72) ? ["Strength" as const] : []),
    ...(statIds.has(5) || statIds.has(73) ? ["Intellect" as const] : [])
  ];
  return {
    ...(sourceItem.icon
      ? { iconUrl: `https://wow.zamimg.com/images/wow/icons/large/${sourceItem.icon.toLowerCase()}.jpg` }
      : {}),
    ...(profiles.length > 0 ? { profiles } : {}),
    ...(eligibleSpecializations.length > 0 ? { eligibleSpecializations } : {}),
    ...(sourceItem.weaponType && primaryStats.length > 0 ? { primaryStats } : {})
  };
}

function item(
  id: string,
  wowItemId: number,
  name: string,
  kind: CatalogItemKind,
  slot: CatalogSlot,
  extra: Partial<CatalogLootItem> = {}
): CatalogLootItem {
  return {
    id: `midnight-s2-${id}`,
    wowItemId,
    name,
    kind,
    slot,
    ...extra,
    ...sourceEnrichment(wowItemId)
  };
}

function armor(
  id: string,
  wowItemId: number,
  name: string,
  armorType: CatalogArmorType,
  slot: CatalogSlot
): CatalogLootItem {
  return item(id, wowItemId, name, "armor", slot, { armorType });
}

function accessory(
  id: string,
  wowItemId: number,
  name: string,
  slot: Extract<CatalogSlot, "neck" | "back" | "finger">
): CatalogLootItem {
  return item(id, wowItemId, name, "accessory", slot, { profiles: ALL_PROFILES });
}

function trinket(
  id: string,
  wowItemId: number,
  name: string,
  profiles: CatalogLootProfile[] = ALL_PROFILES,
  extra: Partial<CatalogLootItem> = {}
): CatalogLootItem {
  return item(id, wowItemId, name, "trinket", "trinket", { profiles, ...extra });
}

function weapon(
  id: string,
  wowItemId: number,
  name: string,
  weaponType: string,
  profiles: CatalogLootProfile[],
  eligibleClasses?: string[],
  slot: Extract<CatalogSlot, "main_hand" | "off_hand"> = "main_hand"
): CatalogLootItem {
  return item(id, wowItemId, name, "weapon", slot, {
    weaponType,
    profiles,
    ...(eligibleClasses ? { eligibleClasses } : {})
  });
}

function tier(
  id: string,
  wowItemId: number,
  name: string,
  armorType: CatalogArmorType,
  slot: Extract<CatalogSlot, "head" | "shoulder" | "chest" | "hands" | "legs">
): CatalogLootItem {
  return item(id, wowItemId, name, "tier", slot, { armorType });
}

function boss(
  id: string,
  name: string,
  normal: number,
  heroic: number,
  mythic: number,
  items: CatalogLootItem[],
  instance = VENOMOUS_ABYSS_INSTANCE
): CatalogBoss {
  return {
    id: `midnight-s2-${id}`,
    instance,
    name,
    itemLevel: { Normal: normal, Heroic: heroic, Mythic: mythic },
    items
  };
}

export const MIDNIGHT_SEASON_2_LOOT_TABLE: CatalogBoss[] = [
  boss("venomous-abyss-nekzali", "Nek'zali the Soulcoiler", 292, 305, 318, [
    armor("nekzali-cloth-legs", 268236, "Initiate's Sacrificial Tights", "Cloth", "legs"),
    armor("nekzali-cloth-feet", 268218, "Nek'zali's Spiritwalkers", "Cloth", "feet"),
    armor("nekzali-leather-chest", 268235, "Vestment of the Awakening", "Leather", "chest"),
    armor("nekzali-leather-wrist", 268240, "Restless Spirit Shackles", "Leather", "wrist"),
    armor("nekzali-mail-head", 268230, "Crown of the Eternal Fang", "Mail", "head"),
    armor("nekzali-mail-waist", 268216, "Cursed Reliquary Cincture", "Mail", "waist"),
    armor("nekzali-plate-head", 268229, "Skullguard of the Risen Sacrifice", "Plate", "head"),
    armor("nekzali-plate-feet", 268245, "Entombed Cultist's Sabatons", "Plate", "feet"),
    weapon("nekzali-int-dagger", 268203, "Hexing Spiritrender", "dagger", INT_PROFILES),
    weapon("nekzali-strength-axe", 268208, "Strongblood's Ceremonial Cleaver", "one-hand axe", ["melee"]),
    weapon("nekzali-fist", 270930, "Tomb-Creeper's Claw", "fist weapon", PHYSICAL_PROFILES),
    accessory("nekzali-back", 268248, "Amani Summoning Shawl", "back"),
    trinket("nekzali-soulcoiler-vessel", 270162, "Soulcoiler Ritual Vessel", ["healer"])
  ]),
  boss("venomous-abyss-entombed-sentinels", "Entombed Sentinels", 295, 308, 321, [
    armor("sentinels-cloth-wrist", 268228, "Venom-Singed Cuffs", "Cloth", "wrist"),
    armor("sentinels-leather-head", 268219, "Shadow Hunter's Warmask", "Leather", "head"),
    armor("sentinels-plate-legs", 268224, "Venom Warden's Greaves", "Plate", "legs"),
    weapon("sentinels-offhand", 268197, "Spine of the Hissing Abyss", "caster off-hand", INT_PROFILES, undefined, "off_hand"),
    weapon("sentinels-two-hand-mace", 268198, "Caustic Keeper-Crusher", "two-hand mace", ["melee"]),
    weapon("sentinels-dagger", 268204, "Ancient Construct's Venomshiv", "dagger", PHYSICAL_PROFILES),
    accessory("sentinels-neck", 268250, "Sentinel's Vitriolic Chain", "neck"),
    trinket("sentinels-seething-core", 270165, "Keeper's Seething Core", PHYSICAL_PROFILES),
    tier("sentinels-cloth-hands", 270910, "Venomwoven Idol", "Cloth", "hands"),
    tier("sentinels-leather-hands", 270911, "Venomcured Idol", "Leather", "hands"),
    tier("sentinels-mail-hands", 270912, "Venomcast Idol", "Mail", "hands"),
    tier("sentinels-plate-hands", 270913, "Venomforged Idol", "Plate", "hands")
  ]),
  boss("venomous-abyss-lost-explorers", "The Lost Explorers", 295, 308, 321, [
    armor("explorers-cloth-head", 268242, "Errant Scrollsage's Hood", "Cloth", "head"),
    armor("explorers-leather-waist", 268227, "Unpossessed Skullsash", "Leather", "waist"),
    armor("explorers-mail-feet", 268258, "Boots of the Reckless Wayfarer", "Mail", "feet"),
    armor("explorers-plate-wrist", 268239, "Shellbound Bracers", "Plate", "wrist"),
    weapon("explorers-shield", 268196, "Venom-Slashed Scuteward", "shield", ALL_PROFILES, ["Warrior", "Paladin", "Shaman"], "off_hand"),
    weapon("explorers-gun", 268200, "Gebbo's Backup Blaster", "gun", ["ranged"], ["Hunter"]),
    weapon("explorers-mace", 268210, "Malevolent Spiritcudgel", "one-hand mace", INT_PROFILES),
    trinket("explorers-shellward", 270160, "First Mate's Shellward", PHYSICAL_PROFILES),
    trinket("explorers-bottomless-bag", 270164, "Gebbo's Bottomless Bag"),
    tier("explorers-cloth-shoulder", 270922, "Venomwoven Remnant", "Cloth", "shoulder"),
    tier("explorers-leather-shoulder", 270923, "Venomcured Remnant", "Leather", "shoulder"),
    tier("explorers-mail-shoulder", 270924, "Venomcast Remnant", "Mail", "shoulder"),
    tier("explorers-plate-shoulder", 270925, "Venomforged Remnant", "Plate", "shoulder")
  ]),
  boss("venomous-abyss-vashnik", "Vashnik the Malignant", 298, 311, 324, [
    armor("vashnik-leather-shoulder", 268246, "Frothing Venom Spaulders", "Leather", "shoulder"),
    armor("vashnik-mail-waist", 268254, "Serpentine Mixing Belt", "Mail", "waist"),
    armor("vashnik-plate-feet", 268260, "Scaled Fiend's Warboots", "Plate", "feet"),
    weapon("vashnik-staff", 268205, "Venomancer's Winged Channeler", "staff", INT_PROFILES),
    weapon("vashnik-two-hand-sword", 268214, "Malignant Toothed Edge", "two-hand sword", ["melee"]),
    accessory("vashnik-ring", 268249, "Vile Alchemist's Band", "finger"),
    trinket("vashnik-umbral-fang", 270161, "Fang of Umbral Malignance", INT_PROFILES),
    trinket("vashnik-sanguine-rancor", 270166, "Vashnik's Sanguine Rancor", PHYSICAL_PROFILES),
    tier("vashnik-cloth-chest", 270926, "Venomwoven Icon", "Cloth", "chest"),
    tier("vashnik-leather-chest", 270927, "Venomcured Icon", "Leather", "chest"),
    tier("vashnik-mail-chest", 270928, "Venomcast Icon", "Mail", "chest"),
    tier("vashnik-plate-chest", 270929, "Venomforged Icon", "Plate", "chest")
  ]),
  boss("venomous-abyss-sszorak", "Sszorak", 298, 311, 324, [
    armor("sszorak-cloth-waist", 268257, "Caustic Chain-Wrapped Sash", "Cloth", "waist"),
    armor("sszorak-leather-hands", 268234, "Ruthless Slaughtergrips", "Leather", "hands"),
    armor("sszorak-mail-feet", 268233, "Ferocious Scaleboots", "Mail", "feet"),
    weapon("sszorak-warglaive", 268201, "Venomous Boneglaive", "warglaive", ["melee", "caster"], ["Demon Hunter"]),
    weapon("sszorak-mace", 268206, "Slithering Savage's Gavel", "one-hand mace", ["melee"]),
    accessory("sszorak-ring", 268252, "Apex Brute's Claw Ring", "finger"),
    trinket("sszorak-ferocity", 270163, "Sszorak's Ferocity", ["melee"]),
    trinket("sszorak-howling-idol", 270174, "Idol of the Howling Nexus", PHYSICAL_PROFILES),
    tier("sszorak-cloth-legs", 270918, "Venomwoven Relic", "Cloth", "legs"),
    tier("sszorak-leather-legs", 270919, "Venomcured Relic", "Leather", "legs"),
    tier("sszorak-mail-legs", 270920, "Venomcast Relic", "Mail", "legs"),
    tier("sszorak-plate-legs", 270921, "Venomforged Relic", "Plate", "legs")
  ]),
  boss("venomous-abyss-twin-fangs", "The Twin Fangs", 298, 311, 324, [
    armor("twin-fangs-cloth-shoulder", 268241, "Ornaments of the Eternal Coil", "Cloth", "shoulder"),
    armor("twin-fangs-leather-feet", 268261, "Bespittled Slitherslippers", "Leather", "feet"),
    armor("twin-fangs-mail-chest", 268223, "Ophidian Fangmail", "Mail", "chest"),
    armor("twin-fangs-plate-hands", 268220, "Scaleplate Strangulators", "Plate", "hands"),
    weapon("twin-fangs-dagger", 268264, "Ravenous Feaster's Fang", "dagger", PHYSICAL_PROFILES),
    accessory("twin-fangs-neck", 268251, "Amulet of the Twin Fangs", "neck"),
    trinket("twin-fangs-everflowing-gland", 270170, "Vexhul's Everflowing Gland"),
    trinket("twin-fangs-antivenom", 270171, "Preternatural Antivenom", ["healer"]),
    tier("twin-fangs-cloth-head", 270914, "Venomwoven Effigy", "Cloth", "head"),
    tier("twin-fangs-leather-head", 270915, "Venomcured Effigy", "Leather", "head"),
    tier("twin-fangs-mail-head", 270916, "Venomcast Effigy", "Mail", "head"),
    tier("twin-fangs-plate-head", 270917, "Venomforged Effigy", "Plate", "head")
  ]),
  boss("venomous-abyss-coiled-altar", "The Coiled Altar", 302, 315, 344, [
    armor("coiled-altar-cloth-hands", 268243, "Grasps of the Eternal Shadow", "Cloth", "hands"),
    armor("coiled-altar-cloth-feet", 268255, "Cackling Soultreads", "Cloth", "feet"),
    armor("coiled-altar-leather-waist", 268256, "Sash of the Forlorn Vessel", "Leather", "waist"),
    armor("coiled-altar-leather-legs", 268225, "Coiled Hex Legguards", "Leather", "legs"),
    armor("coiled-altar-mail-shoulder", 268231, "Soulslither Spaulders", "Mail", "shoulder"),
    armor("coiled-altar-mail-legs", 268237, "Cuisses of the Uncoiled Union", "Mail", "legs"),
    armor("coiled-altar-plate-chest", 268222, "Reckless Spirit Breastplate", "Plate", "chest"),
    armor("coiled-altar-plate-waist", 268259, "Girdle of Toxic Regret", "Plate", "waist"),
    weapon("coiled-altar-sword", 268211, "Baleful Hexblade", "one-hand sword", INT_PROFILES),
    weapon("coiled-altar-one-hand-axe", 268209, "Aman'muso, Warlord's Vengeance", "one-hand axe", PHYSICAL_PROFILES),
    weapon("coiled-altar-two-hand-axe", 268213, "Maze-roa, Warlord's Fury", "two-hand axe", ["melee"]),
    accessory("coiled-altar-back", 268253, "Silken Voodoo Drape", "back"),
    trinket("coiled-altar-dooming-idol", 270169, "Hex Lord's Dooming Idol", INT_PROFILES),
    trinket("coiled-altar-guillotine", 270173, "Zul'jin's Guillotine Technique", PHYSICAL_PROFILES, {
      profileWeights: { melee: 1.5, ranged: 0.35 }
    })
  ]),
  boss("venomous-abyss-ulatek", "Ula'tek", 302, 315, 344, [
    armor("ulatek-cloth-head", 271874, "Venomkeeper's Horrific Cowl", "Cloth", "head"),
    armor("ulatek-leather-head", 271875, "Gaze of the Coiled Watcher", "Leather", "head"),
    armor("ulatek-mail-chest", 271876, "Awoken Dreadfang Cuirass", "Mail", "chest"),
    armor("ulatek-plate-legs", 271878, "Chausses of Unbound Rancor", "Plate", "legs"),
    weapon("ulatek-strength-sword", 268202, "Jaw of the Shackled Goddess", "one-hand sword", ["melee"]),
    weapon(
      "ulatek-polearm",
      268215,
      "Abyssal Broodfiend's Bardiche",
      "polearm",
      ["tank", "melee"],
      ["Druid", "Hunter", "Monk"]
    ),
    weapon("ulatek-bow", 268207, "Caustic Repose Greatbow", "bow", ["ranged"], ["Hunter"]),
    weapon("ulatek-agility-dagger", 271093, "Zatha'tek, Breath of Corruption", "dagger", ["melee"], ["Rogue"]),
    weapon("ulatek-int-dagger", 271092, "Jan'thrazet, the Soul Fang", "dagger", INT_PROFILES),
    accessory("ulatek-neck", 268265, "Aqirbane Reliquary", "neck"),
    trinket("ulatek-font", 270168, "Font of Venomous Rage", DAMAGE_PROFILES),
    trinket("ulatek-heart", 270175, "Voracious Heart of Ula'tek", PHYSICAL_PROFILES),
    item("ulatek-curio", 270909, "Slumbering Coil Curio", "curio", "head", {
      profiles: ALL_PROFILES,
      dropsPerKill: 1
    })
  ]),
  boss("venomous-abyss-trash", "Trash Drop", 292, 305, 318, [
    armor("trash-cloth-shoulder", 271434, "Venom Rite Mantle", "Cloth", "shoulder"),
    armor("trash-cloth-feet", 271435, "Slippers of the Hissing Cult", "Cloth", "feet"),
    armor("trash-leather-waist", 271436, "Slitherscale Girdle", "Leather", "waist"),
    armor("trash-leather-head", 271438, "Temple Delver's Mystic Helm", "Leather", "head"),
    armor("trash-mail-feet", 271440, "Greaves of the Noxious Depths", "Mail", "feet"),
    armor("trash-mail-head", 271441, "Crushing Coiler Coif", "Mail", "head"),
    armor("trash-plate-shoulder", 271444, "Pauldrons of the Forgotten Sacrifice", "Plate", "shoulder"),
    armor("trash-plate-waist", 271445, "Fanged Brute's Greatbelt", "Plate", "waist"),
    accessory("trash-neck", 271638, "Bound Serpent's Jade Eye", "neck")
  ]),
  boss("tidebound-grotto-nymrissa", "Nymrissa Wavecaller", 292, 305, 318, [
    armor("nymrissa-cloth-waist", 268232, "Cincture of the Abyssal Grotto", "Cloth", "waist"),
    armor("nymrissa-cloth-chest", 268221, "Tidebound Sorcereress's Robes", "Cloth", "chest"),
    armor("nymrissa-leather-legs", 268225, "Coiled Hex Legguards", "Leather", "legs"),
    armor("nymrissa-leather-feet", 268247, "Breakwater Boots", "Leather", "feet"),
    armor("nymrissa-mail-wrist", 268217, "Rising Tide Wristguards", "Mail", "wrist"),
    armor("nymrissa-mail-hands", 268238, "Grips of Swirling Fury", "Mail", "hands"),
    armor("nymrissa-plate-shoulder", 268226, "Swelling Sea Spaulders", "Plate", "shoulder"),
    armor("nymrissa-plate-waist", 268244, "Forgotten Grotto Girdle", "Plate", "waist"),
    weapon(
      "nymrissa-agility-staff",
      268199,
      "Tidepiercer's Bubble Popper",
      "two-hand staff",
      PHYSICAL_PROFILES,
      ["Druid", "Hunter", "Monk"]
    ),
    weapon(
      "nymrissa-shield",
      268262,
      "Bubblefin Splash Guard",
      "shield",
      ALL_PROFILES,
      ["Warrior", "Paladin", "Shaman"],
      "off_hand"
    ),
    weapon(
      "nymrissa-offhand",
      268263,
      "Frostscale's Mystic Frond",
      "caster off-hand",
      INT_PROFILES,
      undefined,
      "off_hand"
    ),
    accessory("nymrissa-ring", 268266, "Alluring Bubbleband", "finger"),
    trinket("nymrissa-seastone", 270167, "Wavecaller's Seastone", INT_PROFILES, {
      iconUrl: "https://wow.zamimg.com/images/wow/icons/large/inv_tradeskillitem_sorcererswater.jpg"
    })
  ], TIDEBOUND_GROTTO_INSTANCE)
];

const SEASON_2_ITEM_ID_BY_WOW_ITEM_ID = new Map<number, string>(
  MIDNIGHT_SEASON_2_LOOT_TABLE.flatMap((boss) => boss.items)
    .flatMap((catalogItem) => catalogItem.wowItemId ? [[catalogItem.wowItemId, catalogItem.id] as const] : [])
);

function createWowheadBisRules(): CatalogBisRule[] {
  return MIDNIGHT_SEASON_2_WOWHEAD_BIS_GUIDES.flatMap((entry) => {
    const targets = new Map<number, { rank: 1 | 2; source: string }>();
    const add = (wowItemId: number, rank: 1 | 2, source: string) => {
      const current = targets.get(wowItemId);
      if (!current || rank < current.rank) targets.set(wowItemId, { rank, source });
    };
    entry.overallBis.forEach((wowItemId) => add(wowItemId, 1, "overall BiS"));
    entry.raidTargets.forEach((wowItemId) => add(wowItemId, 2, "raid target"));
    entry.s.forEach((wowItemId) => add(wowItemId, 1, "S-tier trinket"));
    entry.a.forEach((wowItemId) => add(wowItemId, 2, "A-tier trinket"));
    return [...targets].map(([wowItemId, { rank, source }]) => {
    const itemId = SEASON_2_ITEM_ID_BY_WOW_ITEM_ID.get(wowItemId);
    if (!itemId) throw new Error(`Missing Midnight Season 2 catalog item ${wowItemId}`);
    return {
      id: `wowhead-midnight-s2-${entry.classSlug}-${entry.specializationSlug}-${wowItemId}`,
      itemId,
      rank,
      classes: [entry.className],
      specializations: [entry.specialization],
      notes: `Wowhead Midnight Season 2 ${source}: ${entry.url}`
    };
    });
  });
}

export const MIDNIGHT_SEASON_2_BIS_RULES: CatalogBisRule[] = createWowheadBisRules();

export const MIDNIGHT_SEASON_2_LOOT_CATALOG: SeasonLootCatalog = {
  schemaVersion: LOOT_CATALOG_SCHEMA_VERSION,
  id: MIDNIGHT_SEASON_2_CATALOG_ID,
  version: MIDNIGHT_SEASON_2_CATALOG_VERSION,
  name: "Midnight Season 2",
  season: "Midnight S2",
  tierItemIds: [...MIDNIGHT_SEASON_2_TIER_ITEM_IDS],
  bosses: MIDNIGHT_SEASON_2_LOOT_TABLE,
  bisRules: MIDNIGHT_SEASON_2_BIS_RULES
};

// Compatibility aliases for older imports and saved development tooling.
export const MIDNIGHT_SEASON_2_PTR_CATALOG_ID = MIDNIGHT_SEASON_2_CATALOG_ID;
export const MIDNIGHT_SEASON_2_PTR_CATALOG_VERSION = MIDNIGHT_SEASON_2_CATALOG_VERSION;
export const MIDNIGHT_SEASON_2_PTR_SOURCES = MIDNIGHT_SEASON_2_SOURCES;
export const MIDNIGHT_SEASON_2_PTR_READINESS = MIDNIGHT_SEASON_2_READINESS;
export const MIDNIGHT_SEASON_2_PTR_LOOT_TABLE = MIDNIGHT_SEASON_2_LOOT_TABLE;
export const MIDNIGHT_SEASON_2_PTR_LOOT_CATALOG = MIDNIGHT_SEASON_2_LOOT_CATALOG;
