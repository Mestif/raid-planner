import type { WowClass } from "./classColors";

export const TIER_GROUPS = {
  Mystic: ["Demon Hunter", "Monk", "Druid", "Rogue"] as WowClass[],
  Dreadful: ["Mage", "Priest", "Warlock"] as WowClass[],
  Venerated: ["Hunter", "Evoker", "Shaman"] as WowClass[],
  Zenith: ["Death Knight", "Paladin", "Warrior"] as WowClass[]
} as const;

export type TierGroupName = keyof typeof TIER_GROUPS;

const CLASS_TO_GROUP = new Map<WowClass, TierGroupName>(
  (Object.entries(TIER_GROUPS) as [TierGroupName, WowClass[]][]).flatMap(([group, classes]) =>
    classes.map((c) => [c, group] as const)
  )
);

export function getTokenGroupForClass(wowClass: WowClass): TierGroupName | null {
  return CLASS_TO_GROUP.get(wowClass) ?? null;
}

export function getTokenProgress(
  rosterClasses: WowClass[],
  groupName: TierGroupName
): { current: number; total: number } {
  const groupClasses = TIER_GROUPS[groupName];
  const total = groupClasses.length;
  const present = new Set(rosterClasses.filter((c) => groupClasses.includes(c)));
  return { current: present.size, total };
}
