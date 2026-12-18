import type { BoardOptimizationMode } from "../store/useRaidStore";
import type { OptimizationMove, OptimizationReport } from "./optimizationReport";

export function russianPlural(count: number, one: string, few: string, many: string): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export interface SummaryLine {
  tone: "good" | "bad" | "neutral";
  text: string;
}

export function movesByAccount(moves: OptimizationMove[]): Array<[string, OptimizationMove[]]> {
  const groups = new Map<string, OptimizationMove[]>();
  for (const move of moves) groups.set(move.accountName, [...(groups.get(move.accountName) ?? []), move]);
  return [...groups];
}

export function roleChanged(move: OptimizationMove): boolean {
  if (move.kind) return false;
  const role = (value: string) => value.split(" / ").pop() ?? value;
  return role(move.from) !== role(move.to);
}

/** Short count for the variant list: "N перестановок", or "N из ростера" for an empty board. */
export function changeCountText(report: Pick<OptimizationReport, "changedPlayers" | "addedPlayers" | "removedPlayers">): string {
  const added = report.addedPlayers ?? 0;
  const moved = report.changedPlayers - added - (report.removedPlayers ?? 0);
  if (added > 0 && moved === 0) return `${added} из ростера`;
  return `${report.changedPlayers} ${russianPlural(report.changedPlayers, "перестановка", "перестановки", "перестановок")}`;
}

function waveLabel(limit: number): string {
  return limit === 1 ? "P1" : `P1–P${limit}`;
}

export function goalTextFor(mode: BoardOptimizationMode, limit: number): string {
  if (mode === "mythic-progression") {
    return "Мифик-прогресс: цель — убивать боссов. Сначала утилиты, баффы и мета-состав, лут учитывается только при равенстве.";
  }
  const label = mode === "normal-split" ? "Нормал-сплит" : "Героик-сплит";
  return `${label}: цель — одеть первую волну (${waveLabel(limit)}). Сначала обязательные утилиты, затем лут по волнам, затем баланс состава.`;
}

/** Plain-language verdict for one variant, ordered by what matters for the board's mode. */
export function buildOptimizationSummary(report: OptimizationReport): SummaryLine[] {
  const before = report.optimizationBefore;
  const after = report.optimizationAfter;
  const limit = report.lootPriorityLimit ?? 8;
  const mode = after.itemLoot?.mode ?? "heroic-split";
  const mythic = mode === "mythic-progression";
  const v = after.viability;
  const vb = before.viability;
  const utility: SummaryLine[] = [];
  if (v) {
    const missingLust = v.raidsWithoutBloodlust;
    const missingRes = v.raidsWithoutCombatRes;
    const missingGate = mythic ? v.raidsWithoutDemonicGateway ?? 0 : 0;
    if (missingLust + missingRes + missingGate === 0) {
      utility.push({ tone: "good", text: `Bloodlust и боевое воскрешение${mythic ? " и Demonic Gateway" : ""} есть в каждом рейде.` });
    } else {
      const parts = [
        missingLust > 0 ? `без Bloodlust: ${missingLust}` : "",
        missingRes > 0 ? `без боевого воскрешения: ${missingRes}` : "",
        missingGate > 0 ? `без Gateway: ${missingGate}` : ""
      ].filter(Boolean).join(", ");
      utility.push({ tone: "bad", text: `Рейды ${parts}${v.avoidableUtilityGaps > 0 ? " — это можно исправить перестановкой" : " — в ростере не хватает классов"}.` });
    }
    const roleDuplicates = (v.duplicateTanks ?? 0) + (v.duplicateHealers ?? 0);
    const roleDuplicatesBefore = (vb?.duplicateTanks ?? 0) + (vb?.duplicateHealers ?? 0);
    utility.push(roleDuplicates === 0
      ? { tone: "good", text: "У танков и хилов внутри рейда нет повторяющихся классов." }
      : { tone: roleDuplicates < roleDuplicatesBefore ? "neutral" : "bad", text: `Повторы классов: танки ${v.duplicateTanks ?? 0}, хилы ${v.duplicateHealers ?? 0} (было ${roleDuplicatesBefore}).` });
    if ((v.avoidableMainHealerGaps ?? 0) > 0) {
      utility.push({ tone: "bad", text: "Есть рейд без мейн-хила, хотя мейн-хилов хватает на все рейды." });
    }
  }
  const buffsAfter = after.composition?.missingBuffCoverage ?? 0;
  const buffsBefore = before.composition?.missingBuffCoverage ?? 0;
  utility.push(buffsAfter === 0
    ? { tone: "good", text: "Все доступные баффы разнесены так, что каждый рейд получает максимум." }
    : { tone: "bad", text: `Баффы можно разнести лучше: ${buffsAfter} пробел(ов) (было ${buffsBefore}).` });

  const loot: SummaryLine[] = [];
  const activeGaps = (diagnostics: typeof after) => diagnostics.priorities
    .filter((priority) => (priority.activeForLoot ?? priority.priority <= limit))
    .reduce((sum, priority) => sum + (priority.itemPrimaryBisGaps ?? 0), 0);
  const gapsAfter = activeGaps(after);
  const gapsBefore = activeGaps(before);
  const suffix = mythic ? " (в мифике второстепенно)" : "";
  loot.push(gapsAfter === 0
    ? { tone: "good", text: `BiS-цели первой волны (${waveLabel(limit)}) разнесены по рейдам: никто не конкурирует за предмет без необходимости${suffix}.` }
    : { tone: mythic ? "neutral" : "bad", text: `Лишних пересечений BiS-целей у ${waveLabel(limit)}: ${gapsAfter} (было ${gapsBefore})${suffix}.` });
  if (after.itemLoot && before.itemLoot) {
    loot.push({
      tone: "neutral",
      text: `Ожидаемо полезных предметов за неделю: ${Math.round(before.itemLoot.expectedUsefulLoot)} → ${Math.round(after.itemLoot.expectedUsefulLoot)} из ${Math.round(after.itemLoot.expectedDrops)}.`
    });
    if ((after.itemLoot.savedBossKills ?? 0) > 0) {
      loot.push({ tone: "bad", text: `Сейвы этой недели: ${after.itemLoot.savedBossKills} раз персонаж уже убил босса и не получит с него лут.` });
    }
  }
  const added = report.addedPlayers ?? 0;
  const removed = report.removedPlayers ?? 0;
  const moved = report.changedPlayers - added - removed;
  const parts = [
    ...(moved > 0 ? [`перестановок: ${moved}`] : []),
    ...(added > 0 ? [`из ростера в рейды: ${added}`] : []),
    ...(removed > 0 ? [`снимаются с доски: ${removed}`] : [])
  ];
  const changes = parts.join(", ");
  const moves: SummaryLine = report.moves.length === 0
    ? { tone: "neutral", text: "Раскладка не меняется." }
    : { tone: "neutral", text: `${changes.charAt(0).toUpperCase()}${changes.slice(1)} у ${report.changedAccounts} ${russianPlural(report.changedAccounts, "аккаунта", "аккаунтов", "аккаунтов")}.` };
  return [...utility, ...loot, moves];
}
