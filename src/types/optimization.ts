import type { Raid } from "../store/useRaidStore";
import type { OptimizationReport } from "../utils/optimizationReport";

export interface LatestOptimizationResult {
  schemaVersion: 1;
  boardId: string;
  boardName: string;
  appliedAt: number;
  appliedBy: string;
  layoutVersion: number;
  boardRaids: Raid[];
  report: OptimizationReport;
  scoreVector: number[];
  deviation: number;
}

export interface SaveOptimizationResultInput {
  boardId: string;
  report: OptimizationReport;
  scoreVector: number[];
  deviation: number;
}
