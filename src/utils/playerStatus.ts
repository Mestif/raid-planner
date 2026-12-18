import type {
  BoardSaveFilter,
  LockoutStatus,
  Player
} from "../store/useRaidStore";
import { playerHasBoardSave } from "./boardSaves";

export const LOCKOUT_OPTIONS: Array<{ value: LockoutStatus; label: string }> = [
  { value: "clear", label: "Нет убийств после reset" },
  { value: "partial", label: "Есть убийства после reset" },
  { value: "locked", label: "Рейд полностью пройден" }
];

export function getLockoutLabel(status: LockoutStatus): string {
  return LOCKOUT_OPTIONS.find((option) => option.value === status)?.label ?? "Нет убийств после reset";
}

export function getPlayerReadinessIssues(player: Player, saveFilters?: BoardSaveFilter[]): string[] {
  if (saveFilters) return playerHasBoardSave(player, saveFilters) ? ["есть выбранный рейдовый сейв"] : [];
  const issues: string[] = [];
  if (player.lockoutStatus === "locked") issues.push("рейд полностью пройден после reset");
  if (player.lockoutStatus === "partial") issues.push("есть убийства после reset");
  return issues;
}
