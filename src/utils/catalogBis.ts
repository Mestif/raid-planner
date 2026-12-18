import type { CatalogBisRule } from "../../shared/lootCatalog";
import type { Player } from "../store/useRaidStore";
import { getArmorForClass } from "./playerLoot";
import { getCompatibleLootProfiles, inferLootProfileFromSpecialization } from "../../shared/armory";

function normalized(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("en-US");
}

function includesNormalized(values: string[] | undefined, value: string | null | undefined): boolean {
  if (!values || values.length === 0) return true;
  const target = normalized(value);
  return Boolean(target) && values.some((candidate) => normalized(candidate) === target);
}

export function playerMatchesBisRule(player: Player, rule: CatalogBisRule): boolean {
  if (!includesNormalized(rule.classes, player.class)) return false;
  if (rule.specializations?.length) {
    const exactSpecialization = rule.specializations.find((candidate) => normalized(candidate) === normalized(player.specialization));
    if (exactSpecialization) {
      const exactProfile = inferLootProfileFromSpecialization(player.class, exactSpecialization, null);
      if (player.lootProfileLocked && player.lootProfile !== "unassigned" && exactProfile && exactProfile !== player.lootProfile) {
        return false;
      }
    } else {
      if (!player.lootProfileLocked || player.lootProfile === "unassigned") return false;
      const manualRoleMatches = rule.specializations.some((candidate) =>
        inferLootProfileFromSpecialization(player.class, candidate, null) === player.lootProfile
      );
      if (!manualRoleMatches) return false;
    }
  }
  const armorType = player.class ? getArmorForClass(player.class) : null;
  if (rule.armorTypes?.length && (!armorType || !rule.armorTypes.some((candidate) => candidate === armorType))) return false;
  if (rule.lootProfiles?.length && !getCompatibleLootProfiles(player).some((profile) => rule.lootProfiles?.includes(profile))) {
    return false;
  }
  return true;
}
