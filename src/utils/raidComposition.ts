import type { Player } from "../store/useRaidStore";
import { getDpsArchetypeForPlayer, type DpsArchetype } from "./splitOptimizer";

/** Спеки гибридных классов, у которых ближний/дальний бой не определяется классом. */
const DPS_SPEC_ARCHETYPE: Record<string, DpsArchetype> = {
  Feral: "melee",
  Balance: "ranged",
  Enhancement: "melee",
  Elemental: "ranged",
  Survival: "melee",
  "Beast Mastery": "ranged",
  Marksmanship: "ranged"
};

/** Ближний или дальний бой: явный профиль лута, затем спек из Армори, затем класс. */
export function getRaidDpsArchetype(player: Pick<Player, "class" | "lootProfile" | "specialization">): DpsArchetype | null {
  if (player.lootProfile === "melee") return "melee";
  if (player.lootProfile === "caster" || player.lootProfile === "ranged") return "ranged";
  const bySpec = player.specialization ? DPS_SPEC_ARCHETYPE[player.specialization] : undefined;
  if (bySpec) return bySpec;
  return getDpsArchetypeForPlayer(player);
}

export interface RaidDpsComposition {
  melee: number;
  ranged: number;
  unknown: number;
}

export function getRaidDpsComposition(damagers: Pick<Player, "class" | "lootProfile" | "specialization">[]): RaidDpsComposition {
  const result: RaidDpsComposition = { melee: 0, ranged: 0, unknown: 0 };
  for (const player of damagers) {
    const archetype = getRaidDpsArchetype(player);
    if (archetype) result[archetype] += 1;
    else result.unknown += 1;
  }
  return result;
}
