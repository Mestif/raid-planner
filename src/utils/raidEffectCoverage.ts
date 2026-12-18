import type { BoardOptimizationMode, Player } from "../store/useRaidStore";
import {
  ESSENTIAL_RAID_EFFECTS,
  HEROIC_SPLIT_CORE_EFFECTS,
  getRaidEffectsForClass,
  type RaidEffect
} from "./splitOptimizer";

export interface RaidEffectCoverage {
  effect: RaidEffect;
  required: boolean;
  providers: Player[];
}

/** Utilities and buffs a raid needs, in display order, with the characters that provide them. */
export function getRaidEffectCoverage(players: Player[], mode: BoardOptimizationMode): RaidEffectCoverage[] {
  const mythic = mode === "mythic-progression";
  const utilities: RaidEffect[] = ["Bloodlust", "Combat Resurrection", ...(mythic ? ["Demonic Gateway" as RaidEffect] : [])];
  return [...utilities, ...ESSENTIAL_RAID_EFFECTS].map((effect) => ({
    effect,
    // Heroic splits need lust, battle res and the core stat buffs; Mythic needs everything.
    required: mythic || utilities.includes(effect) || HEROIC_SPLIT_CORE_EFFECTS.includes(effect),
    providers: players.filter((player) => getRaidEffectsForClass(player.class).includes(effect))
  }));
}
