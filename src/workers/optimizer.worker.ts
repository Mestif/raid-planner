/// <reference lib="webworker" />

import type { RaidLayoutState } from "../store/useRaidStore";
import type { TierPriority } from "../utils/classColors";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import { getOptimizationDiagnostics } from "../utils/splitOptimizer";
import { optimizeBoardLayout } from "../utils/optimizationSandbox";

interface OptimizeRequest {
  layout: RaidLayoutState;
  boardId: string;
  seeds: number[];
  passes: number;
  lootPriorityLimit: TierPriority;
  catalog?: SeasonLootCatalog;
}

self.onmessage = (event: MessageEvent<OptimizeRequest>) => {
  try {
    const { layout, boardId, seeds, passes, lootPriorityLimit, catalog } = event.data;
    const solutions = seeds.map((seed) => {
      const optimized = optimizeBoardLayout(layout, boardId, seed, passes, lootPriorityLimit, catalog);
      const board = optimized.boards.find((item) => item.id === boardId);
      const diagnostics = getOptimizationDiagnostics(
        optimized.raids.filter((raid) => raid.tier === boardId),
        new Map(optimized.players.map((player) => [player.id, player])),
        lootPriorityLimit,
        {
          saveFilters: board?.saveFilters ?? [],
          boardName: board?.name ?? "",
          mode: board?.optimizationMode,
          catalog,
          targetBossIds: board?.lootTargetBossIds ?? [],
          targetItemIds: board?.lootTargetItemIds ?? []
        }
      );
      return { layout: optimized, deviation: diagnostics.totalPenalty, scoreVector: diagnostics.scoreVector };
    });
    self.postMessage({ ok: true, solutions });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};

export {};
