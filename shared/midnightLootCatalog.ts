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

export type {
  CatalogArmorType,
  CatalogBisRule,
  CatalogBoss,
  CatalogDifficulty,
  CatalogItemKind,
  CatalogLootItem,
  CatalogLootProfile,
  CatalogSlot,
  SeasonLootCatalog
} from "./lootCatalog";

export const MIDNIGHT_LOOT_CATALOG_ID = "midnight-s1";
export const MIDNIGHT_LOOT_CATALOG_VERSION = "2026-07-16.3";

/** Real Wowhead item ids. Virtual armor tier rows intentionally have no item id. */
export const MIDNIGHT_WOW_ITEM_IDS_BY_NAME: Readonly<Record<string, number>> = {
  "Endless March Waistwrap": 249319,
  "Leggings of the Devouring Advance": 249323,
  "Devouring Night's Visage": 249306,
  "Void-Claimed Shinkickers": 249334,
  "Robes of the Voidbound": 249310,
  "Sabatons of Obscurement": 249320,
  "Light-Judged Spaulders": 249313,
  "Light's March Bracers": 249326,
  "Imperator's Banner": 249335,
  "Weight of Command": 249293,
  "Sunstrike Rifle": 249279,
  "Bulwark of Noble Resolve": 249275,
  "Light Company Guidon": 249344,
  "Voracious Wristwraps": 249315,
  "Void-Skinned Bracers": 249327,
  "Frenzy's Rebuke": 249317,
  "Parasite Stompers": 249332,
  "Signet of the Starved Beast": 249336,
  "Hungering Victory": 249925,
  "Inescapable Reach": 249302,
  "Grimoire of the Eternal Light": 249276,
  "Heart of Ancient Hunger": 249342,
  "Despotic Raiment": 249308,
  "Twisted Twilight Sash": 249314,
  "Fallen King's Cuffs": 249304,
  "Crown of the Fractured Tyrant": 249316,
  "Ribbon of Coiled Malice": 249337,
  "Tormentor's Bladed Fists": 249298,
  "Blade of the Final Twilight": 249281,
  "Volatile Void Suffuser": 249341,
  "Wraps of Cosmic Madness": 249340,
  "Slippers of the Midnight Flame": 249305,
  "Vaelgor's Fearsome Grasp": 249321,
  "Nullwalker's Dread Epaulettes": 249318,
  "Ezzorak's Gloombind": 249331,
  "Draconic Nullcape": 249370,
  "Clutchmates' Caress": 249287,
  "Emblazoned Sunglaive": 249280,
  "Gloom-Spattered Dreadscale": 249339,
  "Vaelgor's Final Stare": 249346,
  "War Chaplain's Grips": 249330,
  "Blooming Barklight Spaulders": 249333,
  "Waistcord of the Judged": 249303,
  "Lightblood Greaves": 249311,
  "Bond of Light": 249369,
  "Blade of the Blind Verdict": 249294,
  "Bellamy's Final Judgement": 249277,
  "Litany of Lightblind Wrath": 249808,
  "Gaze of the Unrestrained": 249329,
  "Canopy Walker's Footwraps": 249382,
  "Nightblade's Pantaloons": 249312,
  "Untethered Berserker's Grips": 249325,
  "Hate-Tied Waistchain": 249380,
  "Sunbound Breastplate": 249309,
  "Eternal Voidsong Chain": 249368,
  "Turalyon's False Echo": 249295,
  "Arator's Swift Remembrance": 260423,
  "Ranger-Captain's Lethal Recurve": 249288,
  "Locus-Walker's Ribbon": 249809,
  "Ranger-Captain's Iridescent Insignia": 249345,
  "Dream-Scorched Striders": 249373,
  "Scorn-Scarred Shul'ka's Belt": 249374,
  "Scornbane Waistguard": 249371,
  "Greaves of the Unformed": 249381,
  "Gaze of the Alnseer": 249343,
  "Undreamt God's Oozing Vestige": 249805,
  "Alnscorned Spire": 249278,
  "Tome of Alnscorned Regret": 249922,
  "Whisper-Inscribed Sash": 249376,
  "Echoing Void Mantle": 249328,
  "Radiant Clutchtender's Jerkin": 249322,
  "Eternal Flame Scaleguards": 249324,
  "Darkstrider Treads": 249377,
  "Emberborn Grasps": 249307,
  "Sin'dorei Band of Hope": 249919,
  "Radiant Plume": 249806,
  "Umbral Plume": 260235,
  "The Eternal Egg": 249807,
  "Belo'melorn, the Shattered Talon": 249283,
  "Belo'ren's Swift Talon": 249284,
  "Thalassian Dawnguard": 249921,
  "Chiming Void Curio": 249367,
  "Robes of Endless Oblivion": 249912,
  "Mask of Darkest Intent": 249913,
  "Oblivion Guise": 249914,
  "Extinction Guards": 249915,
  "Amulet of the Abyssal Hymn": 250247,
  "Eye of Midnight": 249920,
  "Light of the Cosmic Crescendo": 249811,
  "Shadow of the Empyrean Requiem": 249810,
  "Lightless Lament": 260408,
  "Alah'endal, the Dawnsong": 249296,
  "Brazier of the Dissonant Dirge": 249286,
  "Rotmire's Sporeheart": 268291,
  "Sporecaller's Blooming Loop": 268290,
  "Mycomancer's Rot Robes": 268284,
  "Luxurious Loamstriders": 268282,
  "Festerbloom Crown": 268283,
  "Sash of the Putrid Giant": 268286,
  "Fungarian Folly Faulds": 268288,
  "Grudgefiend Stompers": 268287,
  "Putrid Tender's Battleplate": 268285,
  "Girdle of Devouring Rot": 268289,
  "Sporelord's Mycelial Insignia": 268292
};

const ALL_PROFILES: CatalogLootProfile[] = ["melee", "caster", "ranged", "healer"];
const INT_PROFILES: CatalogLootProfile[] = ["caster", "healer"];
const PHYSICAL_PROFILES: CatalogLootProfile[] = ["melee", "ranged"];

function item(id: string, name: string, kind: CatalogItemKind, slot: CatalogSlot, extra: Partial<CatalogLootItem> = {}): CatalogLootItem {
  const wowItemId = extra.wowItemId ?? MIDNIGHT_WOW_ITEM_IDS_BY_NAME[name];
  return { id, name, kind, slot, ...(wowItemId ? { wowItemId } : {}), ...extra };
}

function armor(id: string, name: string, armorType: CatalogArmorType, slot: CatalogSlot): CatalogLootItem {
  return item(id, name, "armor", slot, { armorType });
}

function accessory(id: string, name: string, slot: Extract<CatalogSlot, "neck" | "back" | "finger">): CatalogLootItem {
  return item(id, name, "accessory", slot, { profiles: ALL_PROFILES });
}

function trinket(id: string, name: string, profiles: CatalogLootProfile[] = ALL_PROFILES): CatalogLootItem {
  return item(id, name, "trinket", "trinket", { profiles });
}

function weapon(
  id: string,
  name: string,
  weaponType: string,
  profiles: CatalogLootProfile[],
  eligibleClasses?: string[],
  slot: Extract<CatalogSlot, "main_hand" | "off_hand"> = "main_hand"
): CatalogLootItem {
  return item(id, name, "weapon", slot, { weaponType, profiles, eligibleClasses });
}

function tier(slot: Extract<CatalogSlot, "head" | "shoulder" | "chest" | "hands" | "legs">): CatalogLootItem[] {
  return (["Cloth", "Leather", "Mail", "Plate"] as CatalogArmorType[]).map((armorType) =>
    item(`tier-${slot}-${armorType.toLowerCase()}`, `${armorType} tier token: ${slot}`, "tier", slot, { armorType })
  );
}

function boss(
  id: string,
  instance: string,
  name: string,
  normal: number,
  heroic: number,
  mythic: number,
  items: CatalogLootItem[]
): CatalogBoss {
  return { id, instance, name, itemLevel: { Normal: normal, Heroic: heroic, Mythic: mythic }, items };
}

export const MIDNIGHT_LOOT_CATALOG: CatalogBoss[] = [
  boss("voidspire-averzian", "The Voidspire", "Imperator Averzian", 246, 259, 272, [
    armor("averzian-cloth-waist", "Endless March Waistwrap", "Cloth", "waist"),
    armor("averzian-cloth-legs", "Leggings of the Devouring Advance", "Cloth", "legs"),
    armor("averzian-leather-head", "Devouring Night's Visage", "Leather", "head"),
    armor("averzian-leather-feet", "Void-Claimed Shinkickers", "Leather", "feet"),
    armor("averzian-mail-chest", "Robes of the Voidbound", "Mail", "chest"),
    armor("averzian-mail-feet", "Sabatons of Obscurement", "Mail", "feet"),
    armor("averzian-plate-shoulder", "Light-Judged Spaulders", "Plate", "shoulder"),
    armor("averzian-plate-wrist", "Light's March Bracers", "Plate", "wrist"),
    accessory("averzian-back", "Imperator's Banner", "back"),
    weapon("averzian-mace", "Weight of Command", "one-hand mace", ["melee", "caster", "healer"]),
    weapon("averzian-gun", "Sunstrike Rifle", "gun", ["ranged"], ["Hunter"]),
    weapon("averzian-shield", "Bulwark of Noble Resolve", "shield", ["melee", "caster", "healer"], ["Warrior", "Paladin", "Shaman"], "off_hand"),
    trinket("averzian-guidon", "Light Company Guidon")
  ]),
  boss("voidspire-vorasius", "The Voidspire", "Vorasius", 250, 263, 276, [
    armor("vorasius-cloth-wrist", "Voracious Wristwraps", "Cloth", "wrist"),
    armor("vorasius-leather-wrist", "Void-Skinned Bracers", "Leather", "wrist"),
    armor("vorasius-mail-head", "Frenzy's Rebuke", "Mail", "head"),
    armor("vorasius-plate-feet", "Parasite Stompers", "Plate", "feet"),
    accessory("vorasius-ring", "Signet of the Starved Beast", "finger"),
    weapon("vorasius-dagger", "Hungering Victory", "dagger", ["melee", "caster", "healer"]),
    weapon("vorasius-polearm", "Inescapable Reach", "polearm", PHYSICAL_PROFILES),
    weapon("vorasius-offhand", "Grimoire of the Eternal Light", "caster off-hand", INT_PROFILES, undefined, "off_hand"),
    trinket("vorasius-heart", "Heart of Ancient Hunger", PHYSICAL_PROFILES),
    ...tier("hands")
  ]),
  boss("voidspire-salhadaar", "The Voidspire", "Fallen-King Salhadaar", 250, 263, 276, [
    armor("salhadaar-cloth-chest", "Despotic Raiment", "Cloth", "chest"),
    armor("salhadaar-leather-waist", "Twisted Twilight Sash", "Leather", "waist"),
    armor("salhadaar-mail-wrist", "Fallen King's Cuffs", "Mail", "wrist"),
    armor("salhadaar-plate-head", "Crown of the Fractured Tyrant", "Plate", "head"),
    accessory("salhadaar-neck", "Ribbon of Coiled Malice", "neck"),
    weapon("salhadaar-fist", "Tormentor's Bladed Fists", "fist weapon", ["melee"]),
    weapon("salhadaar-sword", "Blade of the Final Twilight", "one-hand sword", ["melee", "caster"]),
    trinket("salhadaar-suffuser", "Volatile Void Suffuser", INT_PROFILES),
    trinket("salhadaar-wraps", "Wraps of Cosmic Madness", PHYSICAL_PROFILES),
    ...tier("shoulder")
  ]),
  boss("voidspire-vaelgor-ezzorak", "The Voidspire", "Vaelgor & Ezzorak", 253, 266, 279, [
    armor("twins-cloth-feet", "Slippers of the Midnight Flame", "Cloth", "feet"),
    armor("twins-leather-hands", "Vaelgor's Fearsome Grasp", "Leather", "hands"),
    armor("twins-mail-shoulder", "Nullwalker's Dread Epaulettes", "Mail", "shoulder"),
    armor("twins-plate-waist", "Ezzorak's Gloombind", "Plate", "waist"),
    accessory("twins-back", "Draconic Nullcape", "back"),
    weapon("twins-mace", "Clutchmates' Caress", "one-hand mace", ["melee", "caster", "healer"]),
    weapon("twins-warglaive", "Emblazoned Sunglaive", "warglaive", ["melee"], ["Demon Hunter"]),
    trinket("twins-dreadscale", "Gloom-Spattered Dreadscale", PHYSICAL_PROFILES),
    trinket("twins-stare", "Vaelgor's Final Stare", INT_PROFILES),
    ...tier("legs")
  ]),
  boss("voidspire-vanguard", "The Voidspire", "Lightblinded Vanguard", 253, 266, 279, [
    armor("vanguard-cloth-hands", "War Chaplain's Grips", "Cloth", "hands"),
    armor("vanguard-leather-shoulder", "Blooming Barklight Spaulders", "Leather", "shoulder"),
    armor("vanguard-mail-waist", "Waistcord of the Judged", "Mail", "waist"),
    armor("vanguard-plate-legs", "Lightblood Greaves", "Plate", "legs"),
    accessory("vanguard-ring", "Bond of Light", "finger"),
    weapon("vanguard-sword", "Blade of the Blind Verdict", "one-hand sword", ["melee", "caster"]),
    weapon("vanguard-mace", "Bellamy's Final Judgement", "two-hand mace", ["melee"]),
    trinket("vanguard-litany", "Litany of Lightblind Wrath", INT_PROFILES),
    ...tier("head")
  ]),
  boss("voidspire-crown", "The Voidspire", "Crown of the Cosmos", 256, 269, 282, [
    armor("crown-cloth-head", "Gaze of the Unrestrained", "Cloth", "head"),
    armor("crown-leather-feet", "Canopy Walker's Footwraps", "Leather", "feet"),
    armor("crown-leather-legs", "Nightblade's Pantaloons", "Leather", "legs"),
    armor("crown-mail-hands", "Untethered Berserker's Grips", "Mail", "hands"),
    armor("crown-plate-waist", "Hate-Tied Waistchain", "Plate", "waist"),
    armor("crown-plate-chest", "Sunbound Breastplate", "Plate", "chest"),
    accessory("crown-neck", "Eternal Voidsong Chain", "neck"),
    weapon("crown-mace", "Turalyon's False Echo", "one-hand mace", ["melee", "caster", "healer"]),
    weapon("crown-sword", "Arator's Swift Remembrance", "one-hand sword", ["melee"]),
    weapon("crown-bow", "Ranger-Captain's Lethal Recurve", "bow", ["ranged"], ["Hunter"]),
    trinket("crown-ribbon", "Locus-Walker's Ribbon", INT_PROFILES),
    trinket("crown-insignia", "Ranger-Captain's Iridescent Insignia", PHYSICAL_PROFILES)
  ]),
  boss("dreamrift-chimaerus", "The Dreamrift", "Chimaerus", 250, 263, 276, [
    armor("chimaerus-cloth-feet", "Dream-Scorched Striders", "Cloth", "feet"),
    armor("chimaerus-leather-waist", "Scorn-Scarred Shul'ka's Belt", "Leather", "waist"),
    armor("chimaerus-mail-waist", "Scornbane Waistguard", "Mail", "waist"),
    armor("chimaerus-plate-feet", "Greaves of the Unformed", "Plate", "feet"),
    trinket("chimaerus-gaze", "Gaze of the Alnseer"),
    trinket("chimaerus-vestige", "Undreamt God's Oozing Vestige", PHYSICAL_PROFILES),
    weapon("chimaerus-staff", "Alnscorned Spire", "staff", PHYSICAL_PROFILES),
    weapon("chimaerus-offhand", "Tome of Alnscorned Regret", "caster off-hand", INT_PROFILES, undefined, "off_hand"),
    ...tier("chest")
  ]),
  boss("march-beloren", "March on Quel'Danas", "Belo'ren", 256, 269, 282, [
    armor("beloren-cloth-waist", "Whisper-Inscribed Sash", "Cloth", "waist"),
    armor("beloren-cloth-shoulder", "Echoing Void Mantle", "Cloth", "shoulder"),
    armor("beloren-leather-chest", "Radiant Clutchtender's Jerkin", "Leather", "chest"),
    armor("beloren-mail-legs", "Eternal Flame Scaleguards", "Mail", "legs"),
    armor("beloren-mail-feet", "Darkstrider Treads", "Mail", "feet"),
    armor("beloren-plate-hands", "Emberborn Grasps", "Plate", "hands"),
    accessory("beloren-ring", "Sin'dorei Band of Hope", "finger"),
    trinket("beloren-plume", "Radiant Plume", PHYSICAL_PROFILES),
    trinket("beloren-umbral-plume", "Umbral Plume", PHYSICAL_PROFILES),
    trinket("beloren-egg", "The Eternal Egg", PHYSICAL_PROFILES),
    weapon("beloren-int-dagger", "Belo'melorn, the Shattered Talon", "dagger", INT_PROFILES),
    weapon("beloren-agi-dagger", "Belo'ren's Swift Talon", "dagger", PHYSICAL_PROFILES),
    weapon("beloren-shield", "Thalassian Dawnguard", "shield", ["melee", "caster", "healer"], ["Warrior", "Paladin", "Shaman"], "off_hand")
  ]),
  boss("march-midnight-falls", "March on Quel'Danas", "Midnight Falls", 256, 269, 282, [
    item("midnight-curio", "Chiming Void Curio", "curio", "head"),
    armor("midnight-cloth-chest", "Robes of Endless Oblivion", "Cloth", "chest"),
    armor("midnight-leather-head", "Mask of Darkest Intent", "Leather", "head"),
    armor("midnight-mail-head", "Oblivion Guise", "Mail", "head"),
    armor("midnight-plate-legs", "Extinction Guards", "Plate", "legs"),
    accessory("midnight-neck", "Amulet of the Abyssal Hymn", "neck"),
    accessory("midnight-ring", "Eye of Midnight", "finger"),
    trinket("midnight-light", "Light of the Cosmic Crescendo", INT_PROFILES),
    trinket("midnight-shadow", "Shadow of the Empyrean Requiem", INT_PROFILES),
    weapon("midnight-warglaive", "Lightless Lament", "warglaive", ["melee", "caster"], ["Demon Hunter"]),
    weapon("midnight-axe", "Alah'endal, the Dawnsong", "two-hand axe", ["melee"]),
    weapon("midnight-staff", "Brazier of the Dissonant Dirge", "staff", INT_PROFILES)
  ]),
  boss("sporefall-rotmire", "Sporefall", "Rotmire", 272, 285, 298, [
    accessory("rotmire-neck", "Rotmire's Sporeheart", "neck"),
    accessory("rotmire-ring", "Sporecaller's Blooming Loop", "finger"),
    armor("rotmire-cloth-chest", "Mycomancer's Rot Robes", "Cloth", "chest"),
    armor("rotmire-cloth-feet", "Luxurious Loamstriders", "Cloth", "feet"),
    armor("rotmire-leather-head", "Festerbloom Crown", "Leather", "head"),
    armor("rotmire-leather-waist", "Sash of the Putrid Giant", "Leather", "waist"),
    armor("rotmire-mail-legs", "Fungarian Folly Faulds", "Mail", "legs"),
    armor("rotmire-mail-feet", "Grudgefiend Stompers", "Mail", "feet"),
    armor("rotmire-plate-chest", "Putrid Tender's Battleplate", "Plate", "chest"),
    armor("rotmire-plate-waist", "Girdle of Devouring Rot", "Plate", "waist"),
    trinket("rotmire-insignia", "Sporelord's Mycelial Insignia")
  ])
];

interface WowheadTrinketTierInput {
  className: string;
  classSlug: string;
  specialization: string;
  specializationSlug: string;
  s: string[];
  a: string[];
}

/**
 * Test-season raid trinkets from the Wowhead Midnight Season 1 spec guides.
 * Non-raid items and tiers below A are intentionally excluded from the planner.
 */
export const MIDNIGHT_WOWHEAD_TRINKET_TIERS: readonly WowheadTrinketTierInput[] = [
  { className: "Death Knight", classSlug: "death-knight", specialization: "Blood", specializationSlug: "blood", s: ["chimaerus-gaze", "averzian-guidon"], a: ["beloren-plume", "beloren-umbral-plume", "vorasius-heart"] },
  { className: "Death Knight", classSlug: "death-knight", specialization: "Frost", specializationSlug: "frost", s: ["averzian-guidon", "chimaerus-gaze", "beloren-plume", "beloren-umbral-plume", "vorasius-heart"], a: [] },
  { className: "Death Knight", classSlug: "death-knight", specialization: "Unholy", specializationSlug: "unholy", s: ["averzian-guidon", "chimaerus-gaze", "beloren-plume", "beloren-umbral-plume", "vorasius-heart"], a: ["rotmire-insignia"] },
  { className: "Demon Hunter", classSlug: "demon-hunter", specialization: "Devourer", specializationSlug: "devourer", s: ["chimaerus-gaze", "twins-stare"], a: ["crown-ribbon"] },
  { className: "Demon Hunter", classSlug: "demon-hunter", specialization: "Havoc", specializationSlug: "havoc", s: ["chimaerus-gaze"], a: ["beloren-plume", "beloren-umbral-plume", "chimaerus-vestige", "crown-insignia"] },
  { className: "Demon Hunter", classSlug: "demon-hunter", specialization: "Vengeance", specializationSlug: "vengeance", s: ["chimaerus-gaze", "averzian-guidon", "rotmire-insignia"], a: ["beloren-umbral-plume", "twins-dreadscale"] },
  { className: "Druid", classSlug: "druid", specialization: "Restoration", specializationSlug: "restoration", s: ["chimaerus-gaze", "crown-ribbon"], a: ["rotmire-insignia", "midnight-light", "twins-stare", "salhadaar-suffuser"] },
  { className: "Druid", classSlug: "druid", specialization: "Guardian", specializationSlug: "guardian", s: ["chimaerus-gaze", "beloren-plume", "beloren-umbral-plume", "rotmire-insignia"], a: ["twins-dreadscale", "chimaerus-vestige", "averzian-guidon"] },
  { className: "Druid", classSlug: "druid", specialization: "Feral", specializationSlug: "feral", s: ["beloren-plume", "beloren-umbral-plume"], a: ["chimaerus-gaze", "crown-insignia"] },
  { className: "Druid", classSlug: "druid", specialization: "Balance", specializationSlug: "balance", s: ["twins-stare", "chimaerus-gaze"], a: ["crown-ribbon"] },
  { className: "Evoker", classSlug: "evoker", specialization: "Augmentation", specializationSlug: "augmentation", s: ["midnight-shadow", "twins-stare"], a: ["rotmire-insignia", "vanguard-litany", "crown-ribbon"] },
  { className: "Evoker", classSlug: "evoker", specialization: "Devastation", specializationSlug: "devastation", s: ["chimaerus-gaze", "twins-stare", "crown-ribbon"], a: ["midnight-shadow"] },
  { className: "Evoker", classSlug: "evoker", specialization: "Preservation", specializationSlug: "preservation", s: ["chimaerus-gaze", "crown-ribbon", "twins-stare"], a: ["rotmire-insignia", "vanguard-litany", "midnight-light", "salhadaar-suffuser"] },
  { className: "Hunter", classSlug: "hunter", specialization: "Beast Mastery", specializationSlug: "beast-mastery", s: ["chimaerus-gaze"], a: ["beloren-plume", "beloren-umbral-plume", "crown-insignia"] },
  { className: "Hunter", classSlug: "hunter", specialization: "Marksmanship", specializationSlug: "marksmanship", s: ["beloren-umbral-plume"], a: ["beloren-plume", "chimaerus-gaze", "averzian-guidon"] },
  { className: "Hunter", classSlug: "hunter", specialization: "Survival", specializationSlug: "survival", s: ["chimaerus-gaze", "beloren-plume", "beloren-umbral-plume"], a: ["crown-insignia", "rotmire-insignia"] },
  { className: "Mage", classSlug: "mage", specialization: "Arcane", specializationSlug: "arcane", s: ["twins-stare", "chimaerus-gaze"], a: ["rotmire-insignia", "midnight-shadow", "salhadaar-wraps"] },
  { className: "Mage", classSlug: "mage", specialization: "Fire", specializationSlug: "fire", s: ["crown-ribbon", "twins-stare", "chimaerus-gaze"], a: ["midnight-shadow"] },
  { className: "Mage", classSlug: "mage", specialization: "Frost", specializationSlug: "frost", s: ["chimaerus-gaze", "twins-stare"], a: ["crown-ribbon", "rotmire-insignia"] },
  { className: "Monk", classSlug: "monk", specialization: "Brewmaster", specializationSlug: "brewmaster", s: ["beloren-plume", "beloren-umbral-plume", "chimaerus-gaze", "crown-insignia", "twins-dreadscale"], a: ["rotmire-insignia", "chimaerus-vestige"] },
  { className: "Monk", classSlug: "monk", specialization: "Mistweaver", specializationSlug: "mistweaver", s: ["chimaerus-gaze"], a: ["vanguard-litany", "midnight-light", "rotmire-insignia", "crown-ribbon", "salhadaar-suffuser"] },
  { className: "Monk", classSlug: "monk", specialization: "Windwalker", specializationSlug: "windwalker", s: ["beloren-plume", "chimaerus-gaze"], a: ["chimaerus-vestige", "averzian-guidon"] },
  { className: "Paladin", classSlug: "paladin", specialization: "Holy", specializationSlug: "holy", s: ["chimaerus-gaze", "crown-ribbon", "vanguard-litany", "rotmire-insignia"], a: ["midnight-light", "twins-stare"] },
  { className: "Paladin", classSlug: "paladin", specialization: "Protection", specializationSlug: "protection", s: ["chimaerus-gaze", "vorasius-heart", "averzian-guidon", "rotmire-insignia"], a: ["chimaerus-vestige", "beloren-plume", "beloren-umbral-plume", "beloren-egg"] },
  { className: "Paladin", classSlug: "paladin", specialization: "Retribution", specializationSlug: "retribution", s: ["beloren-plume", "beloren-umbral-plume", "chimaerus-gaze"], a: ["vorasius-heart"] },
  { className: "Priest", classSlug: "priest", specialization: "Discipline", specializationSlug: "discipline", s: ["chimaerus-gaze", "twins-stare", "vanguard-litany", "rotmire-insignia", "crown-ribbon"], a: ["salhadaar-suffuser"] },
  { className: "Priest", classSlug: "priest", specialization: "Holy", specializationSlug: "holy", s: ["vanguard-litany", "crown-ribbon", "chimaerus-gaze", "rotmire-insignia", "midnight-light"], a: ["twins-stare"] },
  { className: "Priest", classSlug: "priest", specialization: "Shadow", specializationSlug: "shadow", s: ["chimaerus-gaze", "twins-stare"], a: ["crown-ribbon"] },
  { className: "Rogue", classSlug: "rogue", specialization: "Assassination", specializationSlug: "assassination", s: ["chimaerus-gaze"], a: ["beloren-plume", "beloren-umbral-plume", "crown-insignia", "chimaerus-vestige"] },
  { className: "Rogue", classSlug: "rogue", specialization: "Outlaw", specializationSlug: "outlaw", s: ["chimaerus-gaze", "beloren-umbral-plume", "crown-insignia"], a: ["beloren-plume", "averzian-guidon"] },
  { className: "Rogue", classSlug: "rogue", specialization: "Subtlety", specializationSlug: "subtlety", s: ["averzian-guidon", "chimaerus-gaze"], a: ["beloren-plume", "beloren-umbral-plume", "crown-insignia"] },
  { className: "Shaman", classSlug: "shaman", specialization: "Elemental", specializationSlug: "elemental", s: ["chimaerus-gaze", "twins-stare", "crown-ribbon", "rotmire-insignia"], a: [] },
  { className: "Shaman", classSlug: "shaman", specialization: "Enhancement", specializationSlug: "enhancement", s: ["chimaerus-gaze", "beloren-plume"], a: [] },
  { className: "Shaman", classSlug: "shaman", specialization: "Restoration", specializationSlug: "restoration", s: ["chimaerus-gaze"], a: ["midnight-light", "crown-ribbon", "rotmire-insignia", "vanguard-litany"] },
  { className: "Warlock", classSlug: "warlock", specialization: "Affliction", specializationSlug: "affliction", s: ["chimaerus-gaze"], a: ["midnight-shadow", "twins-stare"] },
  { className: "Warlock", classSlug: "warlock", specialization: "Demonology", specializationSlug: "demonology", s: ["chimaerus-gaze"], a: ["crown-ribbon", "twins-stare", "midnight-shadow"] },
  { className: "Warlock", classSlug: "warlock", specialization: "Destruction", specializationSlug: "destruction", s: ["chimaerus-gaze", "twins-stare"], a: ["crown-ribbon", "midnight-shadow"] },
  { className: "Warrior", classSlug: "warrior", specialization: "Arms", specializationSlug: "arms", s: ["chimaerus-gaze", "vorasius-heart"], a: ["beloren-plume", "beloren-umbral-plume", "averzian-guidon"] },
  { className: "Warrior", classSlug: "warrior", specialization: "Fury", specializationSlug: "fury", s: ["chimaerus-gaze", "vorasius-heart"], a: ["beloren-plume", "beloren-umbral-plume", "averzian-guidon"] },
  { className: "Warrior", classSlug: "warrior", specialization: "Protection", specializationSlug: "protection", s: ["chimaerus-gaze", "vorasius-heart", "averzian-guidon", "rotmire-insignia"], a: ["chimaerus-vestige", "beloren-plume", "beloren-umbral-plume", "beloren-egg"] }
];

function createWowheadTrinketBisRules(): CatalogBisRule[] {
  return MIDNIGHT_WOWHEAD_TRINKET_TIERS.flatMap((entry) => ([
    ...entry.s.map((itemId) => ({ itemId, rank: 1 as const, tier: "S" })),
    ...entry.a.map((itemId) => ({ itemId, rank: 2 as const, tier: "A" }))
  ].map(({ itemId, rank, tier }) => ({
    id: `wowhead-midnight-s1-${entry.classSlug}-${entry.specializationSlug}-${itemId}`,
    itemId,
    rank,
    classes: [entry.className],
    specializations: [entry.specialization],
    notes: `Wowhead Midnight Season 1 ${tier}-tier: https://www.wowhead.com/guide/classes/${entry.classSlug}/${entry.specializationSlug}/bis-gear`
  }))));
}

export const MIDNIGHT_TEST_BIS_RULES: CatalogBisRule[] = createWowheadTrinketBisRules();

export const MIDNIGHT_SEASON_LOOT_CATALOG: SeasonLootCatalog = {
  schemaVersion: LOOT_CATALOG_SCHEMA_VERSION,
  id: MIDNIGHT_LOOT_CATALOG_ID,
  version: MIDNIGHT_LOOT_CATALOG_VERSION,
  name: "Midnight Season 1",
  season: "Midnight S1",
  bosses: MIDNIGHT_LOOT_CATALOG,
  bisRules: MIDNIGHT_TEST_BIS_RULES
};
