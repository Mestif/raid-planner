import type { LootProfile, Player } from "../store/useRaidStore";
import type { TierPriority, TierToken, WowClass } from "./classColors";
import { getTokenGroupForClass, type TierGroupName } from "./tierTokens";
import {
  getArmoryProfileUpdates as getSharedArmoryProfileUpdates
} from "../../shared/armory";

export { inferLootProfileFromSpecialization } from "../../shared/armory";

export type ArmorType = "Cloth" | "Leather" | "Mail" | "Plate";

export const ARMOR_LABELS: Record<ArmorType, string> = {
  Cloth: "Ткань",
  Leather: "Кожа",
  Mail: "Кольчуга",
  Plate: "Латы"
};

const ARMOR_BY_CLASS: Record<WowClass, ArmorType> = {
  Warrior: "Plate",
  Paladin: "Plate",
  Hunter: "Mail",
  Rogue: "Leather",
  Priest: "Cloth",
  "Death Knight": "Plate",
  Shaman: "Mail",
  Mage: "Cloth",
  Warlock: "Cloth",
  Monk: "Leather",
  Druid: "Leather",
  "Demon Hunter": "Leather",
  Evoker: "Mail"
};

export const LOOT_PROFILE_OPTIONS: Array<{ value: LootProfile; label: string; description: string }> = [
  { value: "unassigned", label: "Не задан", description: "Не учитывать оружие и тринкеты в оптимизации" },
  { value: "tank", label: "Танк", description: "Танковые тринкеты и подходящее оружие" },
  { value: "melee", label: "Мили", description: "Оружие и тринкеты ближнего боя" },
  { value: "caster", label: "Кастер", description: "Заклинательское оружие и тринкеты" },
  { value: "ranged", label: "Дальний физический", description: "Луки, ружья и физические тринкеты" },
  { value: "healer", label: "Хиллер", description: "Лекарское оружие и тринкеты" }
];

export const LOOT_PROFILE_LABELS: Record<LootProfile, string> = Object.fromEntries(
  LOOT_PROFILE_OPTIONS.map((option) => [option.value, option.label])
) as Record<LootProfile, string>;

const TIER_GROUP_CODES: Record<TierGroupName, "M" | "D" | "V" | "Z"> = {
  Mystic: "M",
  Dreadful: "D",
  Venerated: "V",
  Zenith: "Z"
};

export function getArmorForClass(wowClass: WowClass | ""): ArmorType | null {
  return wowClass ? ARMOR_BY_CLASS[wowClass] ?? null : null;
}

export function getTierFamilyCode(wowClass: WowClass | "", currentToken?: TierToken): "M" | "D" | "V" | "Z" | null {
  if (wowClass) {
    const group = getTokenGroupForClass(wowClass);
    if (group) return TIER_GROUP_CODES[group];
  }
  const code = currentToken?.charAt(0);
  return code === "M" || code === "D" || code === "V" || code === "Z" ? code : null;
}

export function getTierPriority(token: TierToken): TierPriority | null {
  const value = token ? Number.parseInt(token.slice(1), 10) : Number.NaN;
  return value >= 1 && value <= 8 ? value as TierPriority : null;
}

export function tierTokenForPriority(player: Pick<Player, "class" | "tierToken">, priority: TierPriority | null): TierToken {
  if (priority == null) return null;
  const family = getTierFamilyCode(player.class, player.tierToken);
  return family ? `${family}${priority}` as TierToken : player.tierToken;
}

export function getLootProfileLabel(profile: LootProfile): string {
  return LOOT_PROFILE_LABELS[profile] ?? LOOT_PROFILE_LABELS.unassigned;
}

export function getArmoryProfileUpdates(
  player: Pick<Player, "class" | "lootProfileLocked">,
  specialization: string | null | undefined,
  role: string | null | undefined
): Partial<Pick<Player, "specialization" | "lootProfile">> {
  return getSharedArmoryProfileUpdates(player, specialization, role);
}
