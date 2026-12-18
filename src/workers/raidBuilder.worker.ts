/// <reference lib="webworker" />

import highsLoader from "highs";
import highsWasmUrl from "highs/runtime?url";
import type { RaidLayoutState } from "../store/useRaidStore";
import type { TierPriority } from "../utils/classColors";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import { getOptimizationDiagnostics } from "../utils/splitOptimizer";
import { optimizeBoardLayout } from "../utils/optimizationSandbox";
import { solveRaidAssembly, type HighsLike } from "../utils/raidBuilder";

interface BuildRequest {
  layout: RaidLayoutState;
  boardId: string;
  lootPriorityLimit: TierPriority;
  catalog?: SeasonLootCatalog;
  includeBench: boolean;
  seed: number;
}

let highsPromise: Promise<HighsLike> | null = null;

function loadHighs(): Promise<HighsLike> {
  highsPromise ??= highsLoader({ locateFile: () => highsWasmUrl }) as unknown as Promise<HighsLike>;
  return highsPromise;
}

self.onmessage = async (event: MessageEvent<BuildRequest>) => {
  try {
    const { layout, boardId, lootPriorityLimit, catalog, includeBench, seed } = event.data;
    const highs = await loadHighs();
    self.postMessage({ type: "progress", stage: "Решаю модель составов..." });
    const built = solveRaidAssembly(highs, layout, boardId, { lootPriorityLimit, catalog, includeBench });
    self.postMessage({ type: "progress", stage: "Довожу результат точной оценкой..." });
    const assembled: RaidLayoutState = {
      ...layout,
      raids: [...layout.raids.filter((raid) => raid.tier !== boardId), ...built.raids]
    };
    // Polish the solver's answer with the exact lexicographic score.
    const optimized = optimizeBoardLayout(assembled, boardId, seed, 4, lootPriorityLimit, catalog);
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
    self.postMessage({
      type: "done",
      ok: true,
      solution: { layout: optimized, deviation: diagnostics.totalPenalty, scoreVector: diagnostics.scoreVector },
      status: built.status
    });
  } catch (error) {
    self.postMessage({ type: "done", ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};

export {};
