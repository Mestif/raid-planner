import type { DomainPlayer, LootPriority } from "./domain";

export type TierFamily = "M" | "V" | "Z" | "D";

export interface RaidGearPriorityGroup {
  priority: LootPriority;
  playerIds: string[];
  tierCounts: Partial<Record<TierFamily, number>>;
}

export interface RaidGearPlan {
  priorityLimit: LootPriority;
  totalCharacters: number;
  gearingCount: number;
  mainsCount: number;
  altsCount: number;
  compositionOnlyCount: number;
  groups: RaidGearPriorityGroup[];
}

function priorityFor(player: Pick<DomainPlayer, "lootPriority" | "tierToken">): LootPriority | null {
  if (
    typeof player.lootPriority === "number" &&
    Number.isInteger(player.lootPriority) &&
    player.lootPriority >= 1 &&
    player.lootPriority <= 8
  ) {
    return player.lootPriority;
  }
  const legacy = typeof player.tierToken === "string" && /^[MDVZ][1-8]$/.test(player.tierToken)
    ? Number.parseInt(player.tierToken.slice(1), 10)
    : 0;
  return legacy >= 1 && legacy <= 8 ? legacy as LootPriority : null;
}

function tierFamilyFor(player: Pick<DomainPlayer, "tierToken">): TierFamily | null {
  const family = player.tierToken?.charAt(0).toUpperCase();
  return family === "M" || family === "V" || family === "Z" || family === "D" ? family : null;
}

export function buildRaidGearPlan(
  players: Array<Pick<DomainPlayer, "id" | "lootPriority" | "tierToken" | "isGeared">>,
  priorityLimit: LootPriority
): RaidGearPlan {
  const normalizedLimit = (
    Number.isInteger(priorityLimit) && priorityLimit >= 1 && priorityLimit <= 8
      ? priorityLimit
      : 1
  ) as LootPriority;
  const uniquePlayers = [...new Map(players.map((player) => [player.id, player])).values()];
  const groupsByPriority = new Map<LootPriority, RaidGearPriorityGroup>();

  for (const player of uniquePlayers) {
    const priority = priorityFor(player);
    if (player.isGeared || priority == null || priority > normalizedLimit) continue;
    const group = groupsByPriority.get(priority) ?? {
      priority,
      playerIds: [],
      tierCounts: {}
    };
    group.playerIds.push(player.id);
    const family = tierFamilyFor(player);
    if (family) group.tierCounts[family] = (group.tierCounts[family] ?? 0) + 1;
    groupsByPriority.set(priority, group);
  }

  const groups = [...groupsByPriority.values()].sort((left, right) => left.priority - right.priority);
  const mainsCount = groups.find((group) => group.priority === 1)?.playerIds.length ?? 0;
  const gearingCount = groups.reduce((sum, group) => sum + group.playerIds.length, 0);
  return {
    priorityLimit: normalizedLimit,
    totalCharacters: uniquePlayers.length,
    gearingCount,
    mainsCount,
    altsCount: gearingCount - mainsCount,
    compositionOnlyCount: uniquePlayers.length - gearingCount,
    groups
  };
}
