import type { Player, Raid, RaidLayoutState, RaidSlotType } from "../store/useRaidStore";
import type { TierPriority } from "./classColors";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import { optimizationModeFor } from "./itemLootOptimizer";
import {
  applyAccountRowSwap,
  compareOptimizationScoreVectors,
  createSeededRng,
  getAccountPlacements,
  getOptimizationScoreVector,
  OPTIMIZATION_PRIORITY_VECTOR_WIDTH,
  rotatePlacements,
  shuffleArrayWithRng,
  type AccountPlacement
} from "./splitOptimizer";

const ROLES: RaidSlotType[] = ["tanks", "healers", "damagers"];

function cloneRaids(raids: Raid[]): Raid[] {
  return raids.map((raid) => ({
    ...raid,
    tanks: [...raid.tanks],
    healers: [...raid.healers],
    damagers: [...raid.damagers]
  }));
}

function sortRaids(raids: Raid[]): Raid[] {
  return raids.slice().sort((left, right) => {
    const leftNumber = Number.parseInt(left.name.replace(/\D/g, "") || "0", 10);
    const rightNumber = Number.parseInt(right.name.replace(/\D/g, "") || "0", 10);
    return leftNumber - rightNumber;
  });
}

function applyRotation(raids: Raid[], placements: AccountPlacement[], rotation: number): Raid[] {
  const rotationMap = rotatePlacements(placements, rotation);
  return raids.map((raid) => {
    const next = {
      ...raid,
      tanks: [...raid.tanks],
      healers: [...raid.healers],
      damagers: [...raid.damagers]
    };
    for (const placement of placements) {
      if (placement.raidId !== raid.id) continue;
      const playerId = rotationMap.get(`${placement.raidId}::${placement.slotKey}::${placement.slotIndex}`);
      if (playerId != null) next[placement.slotKey][placement.slotIndex] = playerId;
    }
    return next;
  });
}

function applyPlacementPairSwap(
  raids: Raid[],
  left: AccountPlacement,
  right: AccountPlacement
): Raid[] {
  if (left.slotKey !== right.slotKey || left.raidId === right.raidId) return raids;
  const raidsCopy = cloneRaids(raids);
  const leftRaid = raidsCopy.find((raid) => raid.id === left.raidId);
  const rightRaid = raidsCopy.find((raid) => raid.id === right.raidId);
  if (!leftRaid || !rightRaid) return raids;
  if (leftRaid[left.slotKey][left.slotIndex] !== left.playerId) return raids;
  if (rightRaid[right.slotKey][right.slotIndex] !== right.playerId) return raids;
  leftRaid[left.slotKey][left.slotIndex] = right.playerId;
  rightRaid[right.slotKey][right.slotIndex] = left.playerId;
  return raidsCopy;
}

function hasDuplicateAccountInRaid(raids: Raid[], playersById: Map<string, Player>): boolean {
  for (const raid of raids) {
    const accountIds = [...raid.tanks, ...raid.healers, ...raid.damagers]
      .filter(Boolean)
      .map((id) => playersById.get(id)?.accountId)
      .filter(Boolean);
    if (accountIds.length !== new Set(accountIds).size) return true;
  }
  return false;
}

export function optimizeBoardLayout(
  layout: RaidLayoutState,
  boardId: string,
  seed: number,
  passes = 10,
  lootPriorityLimit: TierPriority = 8,
  catalog?: SeasonLootCatalog
): RaidLayoutState {
  if (layout.boards.some((board) => board.id === boardId && board.locked === true)) {
    return structuredClone(layout);
  }

  const playersById = new Map(layout.players.map((player) => [player.id, player]));
  const board = layout.boards.find((item) => item.id === boardId);
  const optimizationContext = {
    saveFilters: board?.saveFilters ?? [],
    boardName: board?.name ?? "",
    mode: board?.optimizationMode,
    catalog,
    targetBossIds: board?.lootTargetBossIds ?? [],
    targetItemIds: board?.lootTargetItemIds ?? []
  };
  let raids = cloneRaids(layout.raids);
  let boardRaids = sortRaids(raids.filter((raid) => raid.tier === boardId));
  if (boardRaids.length < 2) return { ...layout, raids };

  const accountIds = new Set<string>();
  for (const raid of boardRaids) {
    for (const id of [...raid.tanks, ...raid.healers, ...raid.damagers]) {
      const player = id ? playersById.get(id) : null;
      if (player) accountIds.add(player.accountId);
    }
  }

  const vectorFor = (candidate: Raid[]) => getOptimizationScoreVector(
    candidate.filter((raid) => raid.tier === boardId),
    playersById,
    lootPriorityLimit,
    optimizationContext
  );
  const fullScorePrefixLength = vectorFor(raids).length;
  const compositionFirst = optimizationModeFor(optimizationContext) === "mythic-progression";
  const priorityOffset = compositionFirst ? 2 : 1;
  const stagePrefixes = Array.from(new Set([
    1,
    ...(compositionFirst ? [2] : []),
    ...Array.from(
      { length: 8 },
      (_, index) => priorityOffset + (index + 1) * OPTIMIZATION_PRIORITY_VECTOR_WIDTH
    ),
    fullScorePrefixLength
  ]));
  const stagePasses = Math.max(1, Math.ceil(passes / stagePrefixes.length));

  // Lock viability first, then optimize P1-P8 in order so each later wave receives
  // only the useful loot left after higher priorities have eligible recipients.
  for (let stageIndex = 0; stageIndex < stagePrefixes.length; stageIndex += 1) {
    const prefixLength = stagePrefixes[stageIndex];
    const stageSeed = stageIndex + 1;
    const rng = createSeededRng(seed + stageSeed * 1009);
    const accountOrder = shuffleArrayWithRng(Array.from(accountIds), rng);

    for (let pass = 0; pass < stagePasses; pass += 1) {
      let improved = false;
      for (const accountId of accountOrder) {
        boardRaids = sortRaids(raids.filter((raid) => raid.tier === boardId));
        const allPlacements = getAccountPlacements(accountId, boardRaids, playersById);
        for (const role of ROLES) {
          const placements = allPlacements.filter((placement) => placement.slotKey === role);
          if (placements.length <= 1) continue;
          let bestRaids = raids;
          let bestVector = vectorFor(raids);
          for (let rotation = 1; rotation < placements.length; rotation += 1) {
            const candidate = applyRotation(raids, placements, rotation);
            if (hasDuplicateAccountInRaid(candidate.filter((raid) => raid.tier === boardId), playersById)) continue;
            const candidateVector = vectorFor(candidate);
            if (compareOptimizationScoreVectors(candidateVector, bestVector, prefixLength) < 0) {
              bestRaids = candidate;
              bestVector = candidateVector;
            }
            if (prefixLength !== fullScorePrefixLength) continue;

            // A rotation followed by one pair swap reaches permutations that neither
            // cyclic rotations nor isolated swaps can improve toward on their own.
            const rotatedPlacements = getAccountPlacements(
              accountId,
              sortRaids(candidate.filter((raid) => raid.tier === boardId)),
              playersById
            ).filter((placement) => placement.slotKey === role);
            for (let left = 0; left < rotatedPlacements.length; left += 1) {
              for (let right = left + 1; right < rotatedPlacements.length; right += 1) {
                const composite = applyPlacementPairSwap(candidate, rotatedPlacements[left], rotatedPlacements[right]);
                const compositeVector = vectorFor(composite);
                if (compareOptimizationScoreVectors(compositeVector, bestVector, prefixLength) < 0) {
                  bestRaids = composite;
                  bestVector = compositeVector;
                }
              }
            }
          }
          if (bestRaids !== raids) {
            raids = bestRaids;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }

    // A pair swap moves one specific character without rotating the other characters
    // of the account. This is essential when a full row rotation would damage P1.
    let pairSwapImproved = true;
    for (let pass = 0; pass < stagePasses && pairSwapImproved; pass += 1) {
      boardRaids = sortRaids(raids.filter((raid) => raid.tier === boardId));
      let bestPairRaids = raids;
      let bestPairVector = vectorFor(raids);
      const pairAccountOrder = shuffleArrayWithRng(
        Array.from(accountIds),
        createSeededRng(seed + stageSeed * 3571 + pass)
      );
      for (const accountId of pairAccountOrder) {
        const allPlacements = getAccountPlacements(accountId, boardRaids, playersById);
        for (const role of ROLES) {
          const placements = allPlacements.filter((placement) => placement.slotKey === role);
          for (let left = 0; left < placements.length; left += 1) {
            for (let right = left + 1; right < placements.length; right += 1) {
              const candidate = applyPlacementPairSwap(raids, placements[left], placements[right]);
              const candidateVector = vectorFor(candidate);
              if (compareOptimizationScoreVectors(candidateVector, bestPairVector, prefixLength) < 0) {
                bestPairRaids = candidate;
                bestPairVector = candidateVector;
              }
            }
          }
        }
      }
      pairSwapImproved = bestPairRaids !== raids;
      if (pairSwapImproved) raids = bestPairRaids;
    }

    // Whole-row swaps escape local rotation minima while preserving slot roles.
    const accountOrderForSwaps = shuffleArrayWithRng(Array.from(accountIds), createSeededRng(seed + stageSeed * 7919));
    let swapImproved = true;
    for (let pass = 0; pass < stagePasses && swapImproved; pass += 1) {
      swapImproved = false;
      boardRaids = sortRaids(raids.filter((raid) => raid.tier === boardId));
      let currentVector = vectorFor(raids);
      for (let left = 0; left < accountOrderForSwaps.length && !swapImproved; left += 1) {
        for (let right = left + 1; right < accountOrderForSwaps.length && !swapImproved; right += 1) {
          const candidate = applyAccountRowSwap(
            raids,
            accountOrderForSwaps[left],
            accountOrderForSwaps[right],
            boardRaids,
            playersById
          );
          const candidateVector = vectorFor(candidate);
          if (compareOptimizationScoreVectors(candidateVector, currentVector, prefixLength) < 0) {
            raids = candidate;
            currentVector = candidateVector;
            swapImproved = true;
          }
        }
      }
    }
  }

  const optimizedById = new Map(
    raids.filter((raid) => raid.tier === boardId).map((raid) => [raid.id, raid])
  );
  return {
    ...layout,
    raids: layout.raids.map((raid) => raid.tier === boardId ? (optimizedById.get(raid.id) ?? raid) : raid)
  };
}
