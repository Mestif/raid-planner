import type { Account, Player, Raid, RaidLayoutState, RaidSlotType } from "../store/useRaidStore";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import { MIDNIGHT_SEASON_LOOT_CATALOG } from "../../shared/midnightLootCatalog";
import { boardOptimizationSignature } from "../../shared/optimizationSignature";
import { TIER_PRIORITIES, type TierPriority } from "./classColors";
import { getPlayerReadinessIssues } from "./playerStatus";
import {
  hasExplicitLootTargets,
  itemHasProfilePreference,
  optimizationModeFor,
  tierBreakpointNeed,
  usesItemFirstScoring,
  type OptimizationContext
} from "./itemLootOptimizer";
import { buildImportantLootRecipients } from "./importantLootRecipients";
import {
  ESSENTIAL_RAID_EFFECTS,
  HEROIC_REQUIRED_RAID_UTILITIES,
  HEROIC_SPLIT_CORE_EFFECTS,
  MYTHIC_REQUIRED_RAID_UTILITIES,
  RAID_EFFECT_LABELS_RU,
  getArmorForClass,
  getDpsArchetypeForPlayer,
  getLootPriorityForPlayer,
  getOptimizationDiagnostics,
  getRaidEffectsForClass,
  getTokenForClass,
  getTokenFromTierToken,
  compareOptimizationScoreVectors,
  type OptimizationDiagnostics,
  type RaidEffect
} from "./splitOptimizer";
import { scopePlayersToLootSeason } from "./playerSeasonProgress";

interface Placement {
  raidId: string;
  raidName: string;
  role: RaidSlotType;
}

export interface OptimizationMove {
  playerId: string;
  playerName: string;
  accountName: string;
  from: string;
  to: string;
  /** "added": from the roster into a raid; "removed": out of the board. Absent: a move between raids. */
  kind?: "added" | "removed";
}

export interface OptimizationMetrics {
  ilvlSpread: number;
  gearNeedSpread: number;
  readinessWarnings: number;
}

export interface OptimizationRaidSummary {
  raidId: string;
  raidName: string;
  playerCount: number;
  gearTargets: number;
  tanks: string[];
  healers: string[];
  damagers: number;
  meleeDamagers: number;
  rangedDamagers: number;
  unknownDamagers: number;
  conflicts: string[];
  explanations?: OptimizationConflictExplanation[];
}

export interface OptimizationConflictExplanation {
  title: string;
  detail: string;
  alternativesChecked: number;
}

export interface OptimizationReport {
  lootPriorityLimit?: TierPriority;
  currentScore: number;
  candidateScore: number;
  improvement: number;
  changedPlayers: number;
  changedAccounts: number;
  /** Characters brought from the roster (empty board built from scratch). */
  addedPlayers?: number;
  removedPlayers?: number;
  moves: OptimizationMove[];
  before: OptimizationMetrics;
  after: OptimizationMetrics;
  optimizationBefore: OptimizationDiagnostics;
  optimizationAfter: OptimizationDiagnostics;
  raidSummaries: OptimizationRaidSummary[];
  rosterWarnings?: string[];
  tierCoverageNotes?: string[];
  lootTargetNotes?: string[];
  unavoidableNotes?: string[];
  signature: string;
}

const roleLabel: Record<RaidSlotType, string> = {
  tanks: "Танки",
  damagers: "Бойцы",
  healers: "Лекари"
};

function boardRaids(layout: RaidLayoutState, boardId: string): Raid[] {
  return layout.raids.filter((raid) => raid.tier === boardId);
}

function placementsFor(layout: RaidLayoutState, boardId: string): Map<string, Placement> {
  const placements = new Map<string, Placement>();
  for (const raid of boardRaids(layout, boardId)) {
    for (const role of ["tanks", "damagers", "healers"] as const) {
      for (const playerId of raid[role]) {
        if (playerId) placements.set(playerId, { raidId: raid.id, raidName: raid.name, role });
      }
    }
  }
  return placements;
}

function gearNeed(player: Player, lootPriorityLimit: TierPriority): number {
  const priority = getLootPriorityForPlayer(player);
  if (player.isGeared || priority === 0) return 0;
  const waveWeight = priority <= lootPriorityLimit ? 1 : Math.pow(0.35, priority - lootPriorityLimit);
  const tierNeed = tierBreakpointNeed(player.tierPieces);
  const ilvlNeed = player.averageItemLevel == null ? 5 : Math.max(0, 300 - player.averageItemLevel) / 5;
  return waveWeight * (tierNeed + ilvlNeed);
}

function metrics(
  layout: RaidLayoutState,
  boardId: string,
  lootPriorityLimit: TierPriority,
  catalog: SeasonLootCatalog
): OptimizationMetrics {
  const playersById = new Map(scopePlayersToLootSeason(layout.players, catalog).map((player) => [player.id, player]));
  const saveFilters = layout.boards.find((board) => board.id === boardId)?.saveFilters ?? [];
  const raidMetrics = boardRaids(layout, boardId).map((raid) => {
    const players = [...raid.tanks, ...raid.damagers, ...raid.healers]
      .filter(Boolean)
      .map((id) => playersById.get(id))
      .filter((player): player is Player => Boolean(player));
    const ilvls = players.map((player) => player.averageItemLevel).filter((value): value is number => typeof value === "number");
    return {
      averageIlvl: ilvls.length > 0 ? ilvls.reduce((sum, value) => sum + value, 0) / ilvls.length : 0,
      gearNeed: players.reduce((sum, player) => sum + gearNeed(player, lootPriorityLimit), 0),
      warnings: players.reduce((sum, player) => sum + (getPlayerReadinessIssues(player, saveFilters).length > 0 ? 1 : 0), 0)
    };
  });
  const nonZeroIlvls = raidMetrics.map((item) => item.averageIlvl).filter((value) => value > 0);
  const needs = raidMetrics.map((item) => item.gearNeed);
  return {
    ilvlSpread: nonZeroIlvls.length > 1 ? Math.max(...nonZeroIlvls) - Math.min(...nonZeroIlvls) : 0,
    gearNeedSpread: needs.length > 1 ? Math.max(...needs) - Math.min(...needs) : 0,
    readinessWarnings: raidMetrics.reduce((sum, item) => sum + item.warnings, 0)
  };
}

const TOKEN_SHORT: Record<string, string> = {
  Mystic: "M",
  Dreadful: "D",
  Venerated: "V",
  Zenith: "Z"
};

const TOKEN_ORDER = ["Mystic", "Dreadful", "Venerated", "Zenith"] as const;

const ARMOR_SHORT: Record<string, string> = {
  Cloth: "ткань",
  Leather: "кожа",
  Mail: "кольчуга",
  Plate: "латы"
};

const LOOT_SHORT: Record<string, string> = {
  tank: "танк",
  melee: "мили",
  caster: "кастер",
  ranged: "дальний",
  healer: "хиллер"
};

function countCategories(players: Player[], categoryFor: (player: Player) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const player of players) {
    const category = categoryFor(player);
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return counts;
}

type RaidPlayerPlacement = {
  raidIndex: number;
  role: RaidSlotType;
  slotIndex: number;
  player: Player;
};

const SCORE_EPSILON = 0.000001;
const DEFAULT_PRIORITY_SCORE_LABELS = [
  "баланс tier-токенов",
  "баланс типов брони",
  "баланс типов лута",
  "полезность предметов",
  "разброс потребности в гире",
  "полнота данных"
] as const;

const TARGETED_PRIORITY_SCORE_LABELS = [
  "Curio, tier и 2/4-set",
  "истинные BiS-тринкеты",
  "оружие и остальной выбранный гир",
  "покрытие выбранных предметов",
  "разброс предметной потребности",
  "полнота данных"
] as const;

function scoreNumber(value: number): string {
  const normalized = Math.abs(value) < SCORE_EPSILON ? 0 : value;
  return Number.isInteger(normalized) ? String(normalized) : normalized.toFixed(1);
}

function firstScoreDifference(left: number[], right: number[]): number {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (Math.abs((left[index] ?? 0) - (right[index] ?? 0)) > SCORE_EPSILON) return index;
  }
  return -1;
}

function scoreMetricDescription(
  index: number,
  baseline: number[],
  alternative: number[],
  mode: "heroic-split" | "normal-split" | "mythic-progression",
  lootPriorityLimit: TierPriority,
  itemFirst: boolean
): string {
  const priorityScoreLabels = itemFirst ? TARGETED_PRIORITY_SCORE_LABELS : DEFAULT_PRIORITY_SCORE_LABELS;
  const compositionFirst = mode === "mythic-progression";
  if (index === 0) {
    return `жизнеспособность рейдов и обязательные эффекты (штраф ${scoreNumber(baseline[index] ?? 0)} → ${scoreNumber(alternative[index] ?? 0)})`;
  }
  if (compositionFirst && index === 1) {
    return `мета-состав, роли и классовые бафы (штраф ${scoreNumber(baseline[index] ?? 0)} → ${scoreNumber(alternative[index] ?? 0)})`;
  }

  const priorityOffset = compositionFirst ? 2 : 1;
  const priorityEnd = priorityOffset + TIER_PRIORITIES.length * priorityScoreLabels.length;
  if (index >= priorityOffset && index < priorityEnd) {
    const localIndex = index - priorityOffset;
    const priority = Math.floor(localIndex / priorityScoreLabels.length) + 1;
    const metricIndex = localIndex % priorityScoreLabels.length;
    const wave = priority <= lootPriorityLimit ? "активная волна" : "остаточный лут";
    const increaseMetric = itemFirst ? metricIndex <= 3 : metricIndex === 3;
    const currentValue = increaseMetric ? -(baseline[index] ?? 0) : (baseline[index] ?? 0);
    const alternativeValue = increaseMetric ? -(alternative[index] ?? 0) : (alternative[index] ?? 0);
    const valueLabel = increaseMetric ? "значение" : "штраф";
    return `P${priority}, ${wave}: ${priorityScoreLabels[metricIndex]} (${valueLabel} ${scoreNumber(currentValue)} → ${scoreNumber(alternativeValue)})`;
  }

  const trailingIndex = index - priorityEnd;
  if (trailingIndex === 0) {
    return `общее покрытие tier-токенами (штраф ${scoreNumber(baseline[index] ?? 0)} → ${scoreNumber(alternative[index] ?? 0)})`;
  }
  if (trailingIndex === 1) {
    return `риск потерянного предметного лута (${scoreNumber(baseline[index] ?? 0)} → ${scoreNumber(alternative[index] ?? 0)})`;
  }
  return `общий баланс состава (штраф ${scoreNumber(baseline[index] ?? 0)} → ${scoreNumber(alternative[index] ?? 0)})`;
}

function classDistributionDeviation(raids: Raid[], playersById: Map<string, Player>, wowClass: string): number {
  const counts = raids.map((raid) => [...raid.tanks, ...raid.healers, ...raid.damagers]
    .filter(Boolean)
    .reduce((count, playerId) => count + Number(playersById.get(playerId)?.class === wowClass), 0));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const ideal = total / Math.max(1, raids.length);
  return counts.reduce((sum, count) => sum + Math.abs(count - ideal), 0);
}

function raidPlacements(raids: Raid[], playersById: Map<string, Player>): RaidPlayerPlacement[] {
  const placements: RaidPlayerPlacement[] = [];
  raids.forEach((raid, raidIndex) => {
    for (const role of ["tanks", "healers", "damagers"] as const) {
      raid[role].forEach((playerId, slotIndex) => {
        const player = playerId ? playersById.get(playerId) : null;
        if (player) placements.push({ raidIndex, role, slotIndex, player });
      });
    }
  });
  return placements;
}

function explainClassImbalance(
  raids: Raid[],
  raidIndex: number,
  wowClass: string,
  count: number,
  playersById: Map<string, Player>,
  lootPriorityLimit: TierPriority,
  context: OptimizationContext
): OptimizationConflictExplanation {
  const placements = raidPlacements(raids, playersById);
  const members = placements.filter((placement) =>
    placement.raidIndex === raidIndex && placement.player.class === wowClass
  );
  const baselineDiagnostics = getOptimizationDiagnostics(raids, playersById, lootPriorityLimit, context);
  const baselineDeviation = classDistributionDeviation(raids, playersById, wowClass);
  const alternatives: Array<{
    source: Player;
    replacement: Player;
    targetRaidName: string;
    scoreVector: number[];
  }> = [];

  for (const source of members) {
    const sameAccount = placements.filter((placement) =>
      placement.player.accountId === source.player.accountId
      && placement.role === source.role
      && placement.raidIndex !== source.raidIndex
      && placement.player.class !== wowClass
    );
    for (const replacement of sameAccount) {
      const candidate = raids.map((raid) => ({
        ...raid,
        tanks: [...raid.tanks],
        healers: [...raid.healers],
        damagers: [...raid.damagers]
      }));
      candidate[source.raidIndex][source.role][source.slotIndex] = replacement.player.id;
      candidate[replacement.raidIndex][replacement.role][replacement.slotIndex] = source.player.id;
      if (classDistributionDeviation(candidate, playersById, wowClass) >= baselineDeviation - SCORE_EPSILON) continue;
      alternatives.push({
        source: source.player,
        replacement: replacement.player,
        targetRaidName: raids[replacement.raidIndex].name,
        scoreVector: getOptimizationDiagnostics(candidate, playersById, lootPriorityLimit, context).scoreVector
      });
    }
  }

  if (alternatives.length === 0) {
    const names = members.map((member) => member.player.name).join(", ");
    return {
      title: `${wowClass} ×${count}`,
      detail: `Прямой обмен невозможен: у ${names} нет другого персонажа той же роли в рейде с меньшим числом ${wowClass}. Для выравнивания нужна перестройка нескольких аккаунтов или ручная замена состава.`,
      alternativesChecked: 0
    };
  }

  alternatives.sort((left, right) => compareOptimizationScoreVectors(left.scoreVector, right.scoreVector));
  const best = alternatives[0];
  const comparison = compareOptimizationScoreVectors(best.scoreVector, baselineDiagnostics.scoreVector);
  const metricIndex = firstScoreDifference(baselineDiagnostics.scoreVector, best.scoreVector);
  const mode = optimizationModeFor(context);
  const swap = `${best.source.name} ↔ ${best.replacement.name} (${best.targetRaidName})`;
  if (comparison > 0 && metricIndex >= 0) {
    const blockingMetric = scoreMetricDescription(
      metricIndex,
      baselineDiagnostics.scoreVector,
      best.scoreVector,
      mode,
      lootPriorityLimit,
      usesItemFirstScoring(context)
    );
    return {
      title: `${wowClass} ×${count}`,
      detail: `Проверено обменов: ${alternatives.length}. Ближайший вариант ${swap} выровнял бы класс, но ухудшил более ранний критерий «${blockingMetric}». Поэтому баланс класса оставлен на последнем этапе.`,
      alternativesChecked: alternatives.length
    };
  }
  if (comparison < 0 && metricIndex >= 0) {
    const improvedMetric = scoreMetricDescription(
      metricIndex,
      baselineDiagnostics.scoreVector,
      best.scoreVector,
      mode,
      lootPriorityLimit,
      usesItemFirstScoring(context)
    );
    return {
      title: `${wowClass} ×${count}`,
      detail: `Найден допустимый обмен ${swap}, который улучшает «${improvedMetric}». Текущий вариант является локальным минимумом; можно выбрать другой вариант оптимизации или выполнить этот обмен вручную.`,
      alternativesChecked: alternatives.length
    };
  }
  return {
    title: `${wowClass} ×${count}`,
    detail: `Обмен ${swap} выравнивает класс без изменения итоговой оценки. Оптимизатор сохранил текущую раскладку из-за порядка равнозначных вариантов; обмен можно выполнить вручную.`,
    alternativesChecked: alternatives.length
  };
}

function createRaidSummaries(
  layout: RaidLayoutState,
  boardId: string,
  lootPriorityLimit: TierPriority,
  catalog: SeasonLootCatalog
): { summaries: OptimizationRaidSummary[]; rosterWarnings: string[]; tierCoverageNotes: string[]; lootTargetNotes: string[]; unavoidableNotes: string[] } {
  const raids = boardRaids(layout, boardId);
  const playersById = new Map(scopePlayersToLootSeason(layout.players, catalog).map((player) => [player.id, player]));
  const board = layout.boards.find((item) => item.id === boardId);
  const optimizationContext: OptimizationContext = {
    saveFilters: board?.saveFilters ?? [],
    boardName: board?.name ?? "",
    mode: board?.optimizationMode,
    catalog,
    targetBossIds: board?.lootTargetBossIds ?? [],
    targetItemIds: board?.lootTargetItemIds ?? []
  };
  const mode = optimizationModeFor(optimizationContext);
  const targetedLoot = hasExplicitLootTargets(optimizationContext);
  const itemFirst = usesItemFirstScoring(optimizationContext);
  const requiredUtilities = mode === "mythic-progression"
    ? MYTHIC_REQUIRED_RAID_UTILITIES
    : HEROIC_REQUIRED_RAID_UTILITIES;
  const requiredEffects = mode === "mythic-progression"
    ? [...ESSENTIAL_RAID_EFFECTS, ...requiredUtilities]
    : [...HEROIC_SPLIT_CORE_EFFECTS, ...requiredUtilities];
  const playersByRaid = raids.map((raid) => [...raid.tanks, ...raid.healers, ...raid.damagers]
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player)));
  const summaries: OptimizationRaidSummary[] = raids.map((raid, index) => {
    const damagers = raid.damagers
      .filter(Boolean)
      .map((id) => playersById.get(id))
      .filter((player): player is Player => Boolean(player));
    const archetypes = damagers.map(getDpsArchetypeForPlayer);
    return {
    raidId: raid.id,
    raidName: raid.name,
    playerCount: playersByRaid[index].length,
    gearTargets: playersByRaid[index].filter((player) => {
      const priority = getLootPriorityForPlayer(player);
      return !player.isGeared && priority > 0 && priority <= lootPriorityLimit;
    }).length,
    tanks: raid.tanks.filter(Boolean).map((id) => playersById.get(id)?.name ?? id),
    healers: raid.healers.filter(Boolean).map((id) => playersById.get(id)?.name ?? id),
    damagers: damagers.length,
    meleeDamagers: archetypes.filter((archetype) => archetype === "melee").length,
    rangedDamagers: archetypes.filter((archetype) => archetype === "ranged").length,
    unknownDamagers: archetypes.filter((archetype) => archetype == null).length,
    conflicts: [] as string[],
    explanations: [] as OptimizationConflictExplanation[]
    };
  });
  const raidCount = Math.max(1, raids.length);
  const lootTargetNotes: string[] = [];
  const lootShortageNotes: string[] = [];

  if (itemFirst) {
    const importantLoot = buildImportantLootRecipients(catalog, raids, [...playersById.values()], optimizationContext, lootPriorityLimit);
    const priorityLabel = lootPriorityLimit === 1 ? "P1" : `P1–P${lootPriorityLimit}`;
    for (const entry of importantLoot) {
      if (entry.item.kind !== "curio" && entry.item.kind !== "trinket") continue;
      const profilePreferred = entry.item.kind === "trinket" && itemHasProfilePreference(entry.item);
      const counts = entry.raids.map((raid) => entry.item.kind === "trinket"
        ? profilePreferred ? raid.preferredPrimaryActiveRecipients : raid.primaryActiveRecipients
        : raid.criticalActiveRecipients);
      const fallbackCounts = entry.raids.map((raid) => entry.item.kind === "trinket"
        ? profilePreferred ? raid.preferredPrimaryFallbackRecipients : raid.primaryFallbackRecipients
        : raid.criticalFallbackRecipients);
      const total = counts.reduce((sum, count) => sum + count, 0);
      const fallbackTotal = fallbackCounts.reduce((sum, count) => sum + count, 0);
      if (total === 0 && fallbackTotal === 0) continue;
      const itemLabel = entry.item.kind === "curio" ? "Омнитокен" : entry.item.name;
      lootTargetNotes.push(`${itemLabel} · ${priorityLabel}${entry.item.kind === "curio" ? " до 4-set" : profilePreferred ? " приор. BiS" : " BiS"}: ${entry.raids.map((raid, index) => {
        const fallback = counts[index] === 0 && fallbackCounts[index] > 0 && raid.fallbackPriority != null;
        return `${raid.raidName} ${counts[index]}${fallback ? ` → резерв P${raid.fallbackPriority} ×${fallbackCounts[index]}` : ""}`;
      }).join(" · ")}${entry.guaranteedPerKill != null ? ` · дроп ${entry.guaranteedPerKill} на рейд` : ""}`);
      if (total > 0 && total < raidCount) {
        const recipientLabel = entry.item.kind === "curio" ? "получателя до 4-set" : "истинного BiS-получателя";
        lootShortageNotes.push(
          `${itemLabel}: активных ${priorityLabel} получателей ${total} на ${raidCount} рейдов; минимум ${raidCount - total} без ${recipientLabel}.`
        );
      }
      if (entry.item.kind === "curio") {
        const guaranteed = entry.guaranteedPerKill ?? 1;
        const targetCoverage = Math.min(total, raidCount);
        const coveredRaids = counts.filter((count) => count > 0).length;
        counts.forEach((count, raidIndex) => {
          if (count > guaranteed) summaries[raidIndex].conflicts.push(`Лут · омнитокен: ${priorityLabel} ×${count} на ${guaranteed}`);
          if (coveredRaids < targetCoverage && count === 0 && fallbackCounts[raidIndex] === 0) summaries[raidIndex].conflicts.push(`Лут · омнитокен без ${priorityLabel}-получателя до 4-set`);
        });
        continue;
      }
      const targetMax = Math.ceil(total / raidCount);
      const coveredRaids = counts.filter((count) => count > 0).length;
      counts.forEach((count, raidIndex) => {
        if (count > targetMax) summaries[raidIndex].conflicts.push(`Лут · ${entry.item.name}: ${priorityLabel} BiS ×${count}`);
        if (total >= raidCount && coveredRaids < raidCount && count === 0) {
          const fallback = fallbackCounts[raidIndex] > 0 && entry.raids[raidIndex].fallbackPriority != null
            ? `; только резерв P${entry.raids[raidIndex].fallbackPriority} ×${fallbackCounts[raidIndex]}`
            : "";
          summaries[raidIndex].conflicts.push(`Лут · нет ${priorityLabel} BiS на ${entry.item.name}${fallback}`);
        }
      });
    }
  }

  const mainHealersByRaid = raids.map((raid) => raid.healers
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player) && getLootPriorityForPlayer(player) === 1));
  const mainHealerTotal = mainHealersByRaid.reduce((sum, players) => sum + players.length, 0);
  const mainHealerTargetMax = Math.ceil(mainHealerTotal / raidCount);
  const mainHealerTargetCoverage = Math.min(mainHealerTotal, raidCount);
  const mainHealerCoveredRaids = mainHealersByRaid.filter((players) => players.length > 0).length;
  mainHealersByRaid.forEach((players, raidIndex) => {
    if (players.length > mainHealerTargetMax) {
      summaries[raidIndex].conflicts.push(
        `Состав · мейн-хилы P1 ×${players.length}: ${players.map((player) => player.name).join(", ")}`
      );
    }
    if (mainHealerTotal >= raidCount && players.length === 0) {
      summaries[raidIndex].conflicts.push("Состав · нет мейн-хила P1");
    }
  });

  for (const priority of targetedLoot ? [] : TIER_PRIORITIES) {
    if (priority > lootPriorityLimit) continue;
    const groups = playersByRaid.map((players) => players.filter(
      (player) => !player.isGeared && getLootPriorityForPlayer(player) === priority
    ));
    const categories: Array<{
      name: string;
      categoryFor: (player: Player) => string | null;
      label: (category: string) => string;
    }> = [
      {
        name: "tier",
        categoryFor: (player) => getTokenForClass(player.class) ?? getTokenFromTierToken(player.tierToken),
        label: (category) => TOKEN_SHORT[category] ?? category
      },
      {
        name: "броня",
        categoryFor: (player) => getArmorForClass(player.class),
        label: (category) => ARMOR_SHORT[category] ?? category
      },
      {
        name: "лут",
        categoryFor: (player) => player.lootProfile === "unassigned" ? null : player.lootProfile,
        label: (category) => LOOT_SHORT[category] ?? category
      }
    ];
    for (const categoryConfig of categories) {
      const totalCounts = countCategories(groups.flat(), categoryConfig.categoryFor);
      const raidCounts = groups.map((players) => countCategories(players, categoryConfig.categoryFor));
      for (const [category, total] of totalCounts) {
        const targetMax = Math.ceil(total / raidCount);
        raidCounts.forEach((counts, raidIndex) => {
          const count = counts.get(category) ?? 0;
          if (count > targetMax) {
            summaries[raidIndex].conflicts.push(`P${priority} · ${categoryConfig.name} ${categoryConfig.label(category)} ×${count}`);
          }
        });
      }
    }
  }

  const allPriorityGroups = playersByRaid.map((players) => players.filter(
    (player) => !player.isGeared && getLootPriorityForPlayer(player) > 0
  ));
  const allTierTotals = countCategories(
    allPriorityGroups.flat(),
    (player) => getTokenForClass(player.class) ?? getTokenFromTierToken(player.tierToken)
  );
  const allTierRaidCounts = allPriorityGroups.map((players) => countCategories(
    players,
    (player) => getTokenForClass(player.class) ?? getTokenFromTierToken(player.tierToken)
  ));
  const tierCoverageNotes: string[] = [];
  for (const token of targetedLoot ? [] : TOKEN_ORDER) {
    const total = allTierTotals.get(token) ?? 0;
    if (total === 0) continue;
    const tokenLabel = TOKEN_SHORT[token] ?? token;
    const targetMax = Math.ceil(total / raidCount);
    const targetCoverage = Math.min(total, raidCount);
    const coveredRaids = allTierRaidCounts.filter((counts) => (counts.get(token) ?? 0) > 0).length;
    allTierRaidCounts.forEach((counts, raidIndex) => {
      const count = counts.get(token) ?? 0;
      if (count > targetMax && !summaries[raidIndex].conflicts.some((conflict) => conflict.includes(`tier ${tokenLabel} ×`))) {
        summaries[raidIndex].conflicts.push(`Все P · tier ${tokenLabel} ×${count}`);
      }
      if (total >= raidCount && coveredRaids < raidCount && count === 0) {
        summaries[raidIndex].conflicts.push(`Все P · нет tier ${tokenLabel}`);
      }
    });
    if (total < raidCount) {
      tierCoverageNotes.push(`Tier ${tokenLabel}: целей ${total} на ${raidCount} рейдов; минимум без ${tokenLabel}: ${raidCount - total}.`);
    }
    if (coveredRaids < targetCoverage) {
      tierCoverageNotes.push(`Tier ${tokenLabel}: покрыто ${coveredRaids} из ${targetCoverage} возможных рейдов; потеряно из-за дублей: ${targetCoverage - coveredRaids}.`);
    }
  }

  const classTotals = countCategories(playersByRaid.flat(), (player) => player.class || null);
  const classCounts = playersByRaid.map((players) => countCategories(players, (player) => player.class || null));
  for (const [wowClass, total] of classTotals) {
    const targetMax = Math.ceil(total / raidCount);
    classCounts.forEach((counts, raidIndex) => {
      const count = counts.get(wowClass) ?? 0;
      if (count > targetMax) {
        const names = playersByRaid[raidIndex]
          .filter((player) => player.class === wowClass)
          .map((player) => player.name)
          .join(", ");
        summaries[raidIndex].conflicts.push(`Состав · ${wowClass} ×${count}: ${names}`);
        summaries[raidIndex].explanations?.push(explainClassImbalance(
          raids,
          raidIndex,
          wowClass,
          count,
          playersById,
          lootPriorityLimit,
          optimizationContext
        ));
      }
    });
  }

  raids.forEach((raid, raidIndex) => {
    const duplicateRoleClasses = (ids: string[]) => {
      const players = ids
        .filter(Boolean)
        .map((id) => playersById.get(id))
        .filter((player): player is Player => Boolean(player?.class));
      const counts = new Map<string, Player[]>();
      for (const player of players) {
        const sameClass = counts.get(player.class) ?? [];
        sameClass.push(player);
        counts.set(player.class, sameClass);
      }
      return Array.from(counts).filter(([, members]) => members.length > 1);
    };
    for (const [wowClass, members] of duplicateRoleClasses(raid.healers)) {
      summaries[raidIndex].conflicts.unshift(
        `Состав · хилы ${wowClass} ×${members.length}: ${members.map((player) => player.name).join(", ")}`
      );
    }
    for (const [wowClass, members] of duplicateRoleClasses(raid.tanks)) {
      summaries[raidIndex].conflicts.unshift(
        `Состав · танки ${wowClass} ×${members.length}: ${members.map((player) => player.name).join(", ")}`
      );
    }
    if (summaries[raidIndex].damagers >= 6 && summaries[raidIndex].meleeDamagers === 0) {
      summaries[raidIndex].conflicts.unshift("Состав · нет мили-бойцов");
    }
    if (summaries[raidIndex].damagers >= 6 && summaries[raidIndex].rangedDamagers === 0) {
      summaries[raidIndex].conflicts.unshift("Состав · нет ренж-бойцов");
    }
  });

  const effectCounts = playersByRaid.map((players) => {
    const counts = new Map<RaidEffect, number>();
    for (const player of players) {
      for (const effect of getRaidEffectsForClass(player.class)) {
        counts.set(effect, (counts.get(effect) ?? 0) + 1);
      }
    }
    return counts;
  });
  const providerTotal = (effect: RaidEffect) => effectCounts.reduce(
    (sum, counts) => sum + (counts.get(effect) ?? 0),
    0
  );
  const rosterProviderTotal = (effect: RaidEffect) => layout.players.filter(
    (player) => getRaidEffectsForClass(player.class).includes(effect)
  ).length;
  const rosterWarnings: string[] = [];
  const unavoidableNotes: string[] = [...lootShortageNotes];
  if (mainHealerTotal < raidCount) {
    unavoidableNotes.push(
      `Мейн-хилы P1: доступно ${mainHealerTotal} на ${raidCount} рейдов; минимум ${raidCount - mainHealerTotal} рейдов без мейн-хила.`
    );
  } else if (mainHealerCoveredRaids < mainHealerTargetCoverage) {
    unavoidableNotes.push(
      `Мейн-хилы P1: покрыто ${mainHealerCoveredRaids} из ${mainHealerTargetCoverage} возможных рейдов; ${mainHealerTargetCoverage - mainHealerCoveredRaids} можно распределить лучше.`
    );
  }
  for (const effect of requiredEffects) {
    const total = providerTotal(effect);
    if (total < raids.length) {
      const rosterTotal = rosterProviderTotal(effect);
      rosterWarnings.push(`${RAID_EFFECT_LABELS_RU[effect]}: назначено ${total}, в ростере ${rosterTotal}, нужно ${raids.length}`);
      if (rosterTotal < raids.length) {
        unavoidableNotes.push(`${RAID_EFFECT_LABELS_RU[effect]}: доступно ${rosterTotal} на ${raids.length} рейдов; минимум ${raids.length - rosterTotal} без эффекта.`);
      }
    }
  }

  const boardPlayerIds = new Set(raids.flatMap((raid) => [...raid.tanks, ...raid.healers, ...raid.damagers]).filter(Boolean));
  const boardPlayers = layout.players.filter((player) => boardPlayerIds.has(player.id));
  const unknownClass = boardPlayers.filter((player) => !player.class).length;
  const unknownProfile = boardPlayers.filter((player) => player.lootProfile === "unassigned").length;
  const unknownGear = boardPlayers.filter((player) => player.averageItemLevel == null).length;
  if (unknownClass > 0 || unknownProfile > 0 || unknownGear > 0) {
    unavoidableNotes.push(`Неполные данные: без класса ${unknownClass}, без типа лута ${unknownProfile}, без ilvl ${unknownGear}. До заполнения применяется штраф неопределённости.`);
  }

  summaries.forEach((summary, raidIndex) => {
    const essentialForMode = mode === "mythic-progression" ? ESSENTIAL_RAID_EFFECTS : HEROIC_SPLIT_CORE_EFFECTS;
    const missingEssential = essentialForMode.filter(
      (effect) => (effectCounts[raidIndex].get(effect) ?? 0) === 0
    );
    const missingRequired = requiredUtilities.filter(
      (effect) => (effectCounts[raidIndex].get(effect) ?? 0) === 0
    );
    const critical: string[] = [];
    if (missingEssential.length > 0) {
      critical.push(`Обязательные · нет ${missingEssential.map((effect) => RAID_EFFECT_LABELS_RU[effect]).join(", ")}`);
    }
    if (missingRequired.length > 0) {
      critical.push(`Утилити · нет ${missingRequired.map((effect) => RAID_EFFECT_LABELS_RU[effect]).join(", ")}`);
    }
    summary.conflicts = [...critical, ...summary.conflicts];
  });
  return { summaries, rosterWarnings, tierCoverageNotes, lootTargetNotes, unavoidableNotes };
}

/** Rebuilds display-only details for reports saved by an older client version. */
export function refreshOptimizationReportDetails(
  report: OptimizationReport,
  layout: RaidLayoutState,
  boardId: string,
  catalog: SeasonLootCatalog = MIDNIGHT_SEASON_LOOT_CATALOG
): OptimizationReport {
  const details = createRaidSummaries(layout, boardId, report.lootPriorityLimit ?? 8, catalog);
  return {
    ...report,
    raidSummaries: details.summaries,
    rosterWarnings: details.rosterWarnings,
    tierCoverageNotes: details.tierCoverageNotes,
    lootTargetNotes: details.lootTargetNotes,
    unavoidableNotes: details.unavoidableNotes
  };
}

export function getBoardSignature(layout: RaidLayoutState, boardId: string, catalog?: SeasonLootCatalog): string {
  const board = layout.boards.find((item) => item.id === boardId);
  return boardOptimizationSignature(board, boardRaids(layout, boardId), layout.players, catalog);
}

export function createOptimizationReport(
  current: RaidLayoutState,
  candidate: RaidLayoutState,
  boardId: string,
  currentScore: number,
  candidateScore: number,
  lootPriorityLimit: TierPriority = 8,
  catalog?: SeasonLootCatalog
): OptimizationReport {
  const activeCatalog = catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  const beforePlacements = placementsFor(current, boardId);
  const afterPlacements = placementsFor(candidate, boardId);
  const playersById = new Map(current.players.map((player) => [player.id, player]));
  const accountsById = new Map(current.accounts.map((account: Account) => [account.id, account]));
  const moves: OptimizationMove[] = [];
  const changedAccountIds = new Set<string>();
  const candidatePlayersById = new Map(candidate.players.map((player) => [player.id, player]));
  const raidSummaryResult = createRaidSummaries(candidate, boardId, lootPriorityLimit, activeCatalog);
  const currentBoard = current.boards.find((board) => board.id === boardId);
  const candidateBoard = candidate.boards.find((board) => board.id === boardId);
  const currentContext: OptimizationContext = {
    saveFilters: currentBoard?.saveFilters ?? [],
    boardName: currentBoard?.name ?? "",
    mode: currentBoard?.optimizationMode,
    catalog,
    targetBossIds: currentBoard?.lootTargetBossIds ?? [],
    targetItemIds: currentBoard?.lootTargetItemIds ?? []
  };
  const candidateContext: OptimizationContext = {
    saveFilters: candidateBoard?.saveFilters ?? [],
    boardName: candidateBoard?.name ?? "",
    mode: candidateBoard?.optimizationMode,
    catalog,
    targetBossIds: candidateBoard?.lootTargetBossIds ?? [],
    targetItemIds: candidateBoard?.lootTargetItemIds ?? []
  };

  let addedPlayers = 0;
  let removedPlayers = 0;
  const pushMove = (playerId: string, from: string, to: string, kind?: OptimizationMove["kind"]) => {
    const player = playersById.get(playerId);
    if (!player) return false;
    changedAccountIds.add(player.accountId);
    moves.push({
      playerId,
      playerName: player.name,
      accountName: accountsById.get(player.accountId)?.nickname ?? player.name,
      from,
      to,
      ...(kind ? { kind } : {})
    });
    return true;
  };
  for (const [playerId, after] of afterPlacements) {
    const before = beforePlacements.get(playerId);
    if (before && before.raidId === after.raidId && before.role === after.role) continue;
    const to = `${after.raidName} / ${roleLabel[after.role]}`;
    if (!before) {
      if (pushMove(playerId, "Ростер", to, "added")) addedPlayers += 1;
      continue;
    }
    pushMove(playerId, `${before.raidName} / ${roleLabel[before.role]}`, to);
  }
  for (const [playerId, before] of beforePlacements) {
    if (afterPlacements.has(playerId)) continue;
    if (pushMove(playerId, `${before.raidName} / ${roleLabel[before.role]}`, "Ростер", "removed")) removedPlayers += 1;
  }

  moves.sort((left, right) => left.accountName.localeCompare(right.accountName, "ru"));
  return {
    lootPriorityLimit,
    currentScore: Math.round(currentScore),
    candidateScore: Math.round(candidateScore),
    improvement: Math.round(currentScore - candidateScore),
    changedPlayers: moves.length,
    changedAccounts: changedAccountIds.size,
    addedPlayers,
    removedPlayers,
    moves,
    before: metrics(current, boardId, lootPriorityLimit, activeCatalog),
    after: metrics(candidate, boardId, lootPriorityLimit, activeCatalog),
    optimizationBefore: getOptimizationDiagnostics(boardRaids(current, boardId), playersById, lootPriorityLimit, currentContext),
    optimizationAfter: getOptimizationDiagnostics(boardRaids(candidate, boardId), candidatePlayersById, lootPriorityLimit, candidateContext),
    raidSummaries: raidSummaryResult.summaries,
    rosterWarnings: raidSummaryResult.rosterWarnings,
    tierCoverageNotes: raidSummaryResult.tierCoverageNotes,
    lootTargetNotes: raidSummaryResult.lootTargetNotes,
    unavoidableNotes: raidSummaryResult.unavoidableNotes,
    signature: getBoardSignature(candidate, boardId, catalog)
  };
}
