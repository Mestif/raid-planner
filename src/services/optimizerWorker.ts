import type { RaidLayoutState } from "../store/useRaidStore";
import type { TierPriority } from "../utils/classColors";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";

export interface OptimizationResult {
  layout: RaidLayoutState;
  deviation: number;
  scoreVector: number[];
}

export interface OptimizerRunOptions {
  /** Called after every finished seed with (done, total). */
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

const SEED_TIMEOUT_MS = 90_000;

export class OptimizationCancelledError extends Error {
  constructor() {
    super("Оптимизация отменена");
    this.name = "OptimizationCancelledError";
  }
}

function workerCount(seeds: number): number {
  const cores = typeof navigator !== "undefined" && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 2;
  // Leave one core for the UI thread.
  return Math.max(1, Math.min(seeds, cores - 1, 6));
}

function runSeeds(
  layout: RaidLayoutState,
  boardId: string,
  seeds: number[],
  passes: number,
  lootPriorityLimit: TierPriority,
  catalog: SeasonLootCatalog | undefined,
  registerWorker: (worker: Worker) => void
): Promise<OptimizationResult[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../workers/optimizer.worker.ts", import.meta.url), { type: "module" });
    registerWorker(worker);
    const timeout = window.setTimeout(() => {
      worker.terminate();
      reject(new Error("Оптимизация не уложилась в отведённое время"));
    }, SEED_TIMEOUT_MS * seeds.length);
    worker.onmessage = (event: MessageEvent<{ ok: boolean; solutions?: OptimizationResult[]; error?: string }>) => {
      window.clearTimeout(timeout);
      worker.terminate();
      if (!event.data.ok || !event.data.solutions) {
        reject(new Error(event.data.error || "Optimization failed"));
        return;
      }
      resolve(event.data.solutions);
    };
    worker.onerror = (event) => {
      window.clearTimeout(timeout);
      worker.terminate();
      const browserMessage = event.message?.trim();
      reject(new Error(
        browserMessage
          ? `Модуль оптимизации завершился с ошибкой: ${browserMessage}`
          : "Модуль оптимизации не загрузился. Обновите страницу и повторите."
      ));
    };
    worker.postMessage({ layout, boardId, seeds, passes, lootPriorityLimit, catalog });
  });
}

/**
 * Runs every seed in its own worker (bounded by CPU cores), so four seeds take
 * roughly the time of one on a multi-core machine.
 */
export async function optimizeLayoutsInWorker(
  layout: RaidLayoutState,
  boardId: string,
  seeds: number[],
  passes: number,
  lootPriorityLimit: TierPriority,
  catalog?: SeasonLootCatalog,
  options: OptimizerRunOptions = {}
): Promise<OptimizationResult[]> {
  if (options.signal?.aborted) throw new OptimizationCancelledError();
  const workers = new Set<Worker>();
  const lanes = Array.from({ length: workerCount(seeds.length) }, () => [] as number[]);
  seeds.forEach((seed, index) => lanes[index % lanes.length].push(seed));
  let done = 0;
  options.onProgress?.(0, seeds.length);

  let cancel: (() => void) | null = null;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => {
      for (const worker of workers) worker.terminate();
      reject(new OptimizationCancelledError());
    };
    options.signal?.addEventListener("abort", cancel, { once: true });
  });
  try {
    const results = await Promise.race([
      Promise.all(lanes.map(async (lane) => {
        const solutions: OptimizationResult[] = [];
        // Seeds of one lane run one by one so progress updates per seed.
        for (const seed of lane) {
          solutions.push(...await runSeeds(layout, boardId, [seed], passes, lootPriorityLimit, catalog, (worker) => workers.add(worker)));
          done += 1;
          options.onProgress?.(done, seeds.length);
        }
        return solutions;
      })),
      cancelled
    ]);
    return results.flat();
  } catch (error) {
    for (const worker of workers) worker.terminate();
    throw error;
  } finally {
    if (cancel) options.signal?.removeEventListener("abort", cancel);
  }
}

/** Full re-assembly of the board with the HiGHS MIP solver, polished by local search. */
export function buildRaidsInWorker(
  layout: RaidLayoutState,
  boardId: string,
  lootPriorityLimit: TierPriority,
  catalog: SeasonLootCatalog | undefined,
  options: { includeBench: boolean; seed: number; signal?: AbortSignal; onStage?: (stage: string) => void }
): Promise<OptimizationResult & { status: string }> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new OptimizationCancelledError());
      return;
    }
    const worker = new Worker(new URL("../workers/raidBuilder.worker.ts", import.meta.url), { type: "module" });
    const finish = () => {
      window.clearTimeout(timeout);
      options.signal?.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(new OptimizationCancelledError());
    };
    const timeout = window.setTimeout(() => {
      finish();
      reject(new Error("Сборка с нуля не уложилась в отведённое время"));
    }, SEED_TIMEOUT_MS);
    options.signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<{
      type: "progress" | "done";
      stage?: string;
      ok?: boolean;
      solution?: OptimizationResult;
      status?: string;
      error?: string;
    }>) => {
      if (event.data.type === "progress") {
        if (event.data.stage) options.onStage?.(event.data.stage);
        return;
      }
      finish();
      if (!event.data.ok || !event.data.solution) {
        reject(new Error(event.data.error || "Сборка с нуля не удалась"));
        return;
      }
      resolve({ ...event.data.solution, status: event.data.status ?? "" });
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message?.trim() || "Модуль сборки не загрузился. Обновите страницу и повторите."));
    };
    worker.postMessage({ layout, boardId, lootPriorityLimit, catalog, includeBench: options.includeBench, seed: options.seed });
  });
}
