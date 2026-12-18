import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CircleHelp, ShieldCheck, WandSparkles, X } from "lucide-react";
import type { BoardOptimizationMode, Player, RaidLayoutState } from "../store/useRaidStore";
import type { OptimizationReport } from "../utils/optimizationReport";
import { buildOptimizationSummary, changeCountText, goalTextFor, movesByAccount, roleChanged } from "../utils/optimizationSummary";
import { RaidBuffStrip } from "./RaidBuffStrip";
import { useModalEscape } from "../hooks/useModalEscape";

export interface ExplainedOptimizationSolution {
  label: string;
  layout: RaidLayoutState;
  deviation: number;
  scoreVector: number[];
  report: OptimizationReport;
}

interface OptimizationModalProps {
  open: boolean;
  boardName: string;
  solutions: ExplainedOptimizationSolution[];
  hiddenDuplicateCount: number;
  onClose: () => void;
  onApply?: (solution: ExplainedOptimizationSolution) => void;
  readOnly?: boolean;
  appliedAt?: number | null;
  appliedBy?: string | null;
  snapshotOutdated?: boolean;
}

function metricValue(value: number): string {
  return value < 10 ? value.toFixed(1) : Math.round(value).toString();
}

function scoreValue(value: number): string {
  return new Intl.NumberFormat("ru-RU", {
    notation: value >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: 1
  }).format(value);
}

function russianPlural(count: number, one: string, few: string, many: string): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export function OptimizationModal({
  open,
  boardName,
  solutions,
  hiddenDuplicateCount,
  onClose,
  onApply,
  readOnly = false,
  appliedAt,
  appliedBy,
  snapshotOutdated = false
}: OptimizationModalProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) setSelectedIndex(0);
  }, [open, solutions]);

  useModalEscape(open, onClose);
  if (!open || solutions.length === 0) return null;
  const selected = solutions[Math.min(selectedIndex, solutions.length - 1)];
  const { report } = selected;
  const lootPriorityLimit = report.lootPriorityLimit ?? 8;
  const compositionBefore = report.optimizationBefore.composition;
  const compositionAfter = report.optimizationAfter.composition;
  const viabilityBefore = report.optimizationBefore.viability;
  const viabilityAfter = report.optimizationAfter.viability;
  const tierCoverageBefore = report.optimizationBefore.tierCoverage;
  const tierCoverageAfter = report.optimizationAfter.tierCoverage;
  const itemLootBefore = report.optimizationBefore.itemLoot;
  const itemLootAfter = report.optimizationAfter.itemLoot;
  const itemFirst = itemLootAfter?.mode !== "mythic-progression" || tierCoverageAfter?.applied === false;
  const mythicProgression = itemLootAfter?.mode === "mythic-progression";
  const trinketProgress = itemLootAfter?.trinkets;
  const mode: BoardOptimizationMode = itemLootAfter?.mode ?? "heroic-split";
  const goalText = goalTextFor(mode, lootPriorityLimit);
  const summaryLines = buildOptimizationSummary(report);
  const layoutPlayers = new Map(selected.layout.players.map((player) => [player.id, player]));
  const raidPlayers = new Map(selected.layout.raids.map((raid) => [
    raid.id,
    [...raid.tanks, ...raid.healers, ...raid.damagers]
      .map((id) => layoutPlayers.get(id))
      .filter((player): player is Player => Boolean(player))
  ]));

  const metricChange = (before: number, after: number) => (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-gray-600">{metricValue(before)}</span>
      <ArrowRight size={11} />
      <span className={after < before ? "text-emerald-300" : "text-gray-300"}>{metricValue(after)}</span>
    </span>
  );
  const metricIncrease = (before: number, after: number) => (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-gray-600">{metricValue(before)}</span>
      <ArrowRight size={11} />
      <span className={after > before ? "text-emerald-300" : "text-gray-300"}>{metricValue(after)}</span>
    </span>
  );

  return (
    <div className="fixed inset-0 z-[108] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="flex h-[92vh] max-h-[900px] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl" role="dialog" aria-modal="true" aria-label="Результаты оптимизации" onClick={(event) => event.stopPropagation()}>
        <div className="flex shrink-0 items-start justify-between border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-amber-500/10 p-2 text-amber-300"><WandSparkles size={18} /></span>
            <div>
              <h2 className="text-sm font-semibold text-gray-100">{readOnly ? "Последняя оптимизация" : "Варианты оптимизации"}</h2>
              <p className="mt-0.5 text-xs text-gray-500">
                {readOnly
                  ? `Доска «${boardName}»${appliedAt ? ` · применено ${new Date(appliedAt).toLocaleString("ru-RU")}` : ""}${appliedBy ? ` · ${appliedBy}` : ""}`
                  : `Изменяется только доска «${boardName}». Остальные доски не затрагиваются.`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close"><X size={17} /><span className="sr-only">Закрыть</span></button>
        </div>

        <div className={readOnly ? "flex min-h-0 flex-1 overflow-hidden" : "grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)]"}>
          {!readOnly && <aside className="overflow-y-auto border-r border-neutral-800 bg-neutral-950/40 p-3 scrollbar-thin">
            <div className="space-y-2">
              {solutions.map((solution, index) => (
                <button
                  key={solution.report.signature}
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  className={`w-full rounded-md border px-3 py-3 text-left ${selectedIndex === index ? "border-amber-400/60 bg-amber-500/10" : "border-neutral-700 bg-neutral-900 hover:border-neutral-600"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-gray-100">{solution.label}</span>
                    {selectedIndex === index && <Check size={14} className="text-amber-300" />}
                  </div>
                  <div className="mt-2 text-[11px] text-gray-400">{solution.report.changedAccounts} {russianPlural(solution.report.changedAccounts, "аккаунт", "аккаунта", "аккаунтов")} · {changeCountText(solution.report)}</div>
                  <div className={`mt-1 text-[11px] ${solution.report.improvement > 0 ? "text-emerald-300" : "text-gray-500"}`}>
                    {solution.report.improvement > 0 ? "Лучше текущей раскладки" : "Не лучше текущей"}
                  </div>
                  <div className="mt-1 text-[10px] text-gray-500">
                    {buildOptimizationSummary(solution.report).filter((line) => line.tone === "bad").length === 0
                      ? "Без замечаний"
                      : `Замечаний: ${buildOptimizationSummary(solution.report).filter((line) => line.tone === "bad").length}`}
                  </div>
                </button>
              ))}
            </div>
            {hiddenDuplicateCount > 0 && <p className="mt-3 text-[10px] leading-4 text-gray-600">Скрыто одинаковых вариантов: {hiddenDuplicateCount}.</p>}
          </aside>}

          <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-thin">
            {snapshotOutdated && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] leading-4 text-amber-200">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" /> После этой оптимизации доску меняли вручную. Ниже показан сохранённый снимок результата.
              </div>
            )}
            <div className="mb-4 flex flex-wrap items-center gap-2 text-[10px] text-gray-500">
              <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-sky-200">
                Первая волна: {lootPriorityLimit === 1 ? "P1" : `P1–P${lootPriorityLimit}`}
              </span>
              {mythicProgression
                ? <span>Сначала жизнеспособность и мета-состав, затем {lootPriorityLimit === 1 ? "P1" : `P1–P${lootPriorityLimit}`} и остаточный лут</span>
                : lootPriorityLimit < 8 && <span>P{lootPriorityLimit + 1}–P8 получают остаточный полезный лут по порядку</span>}
              {itemLootAfter && (
                <span className="rounded border border-neutral-700 bg-neutral-950/60 px-2 py-1 text-gray-400">
                  {itemLootAfter.mode === "mythic-progression"
                    ? "Mythic-прогресс"
                    : itemLootAfter.mode === "normal-split" ? "Normal-сплиты" : "Heroic-сплиты"} · каталог {itemLootAfter.catalogVersion}
                </span>
              )}
            </div>
            <section className="rounded-md border border-neutral-700 bg-neutral-950/60 px-3 py-3">
              <h3 className="text-xs font-medium text-gray-100">Итог варианта</h3>
              <p className="mt-1 text-[11px] leading-4 text-gray-500">{goalText}</p>
              <ul className="mt-2 space-y-1">
                {summaryLines.map((line) => (
                  <li key={line.text} className={`flex items-start gap-2 text-[12px] leading-5 ${line.tone === "good" ? "text-emerald-200" : line.tone === "bad" ? "text-amber-200" : "text-gray-300"}`}>
                    {line.tone === "good" ? <Check size={14} className="mt-0.5 shrink-0" /> : line.tone === "bad" ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <ArrowRight size={14} className="mt-0.5 shrink-0 text-gray-600" />}
                    <span>{line.text}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-4">
              <h3 className="text-xs font-medium text-gray-200">Что изменится</h3>
              {report.moves.length === 0 ? (
                <p className="mt-2 text-xs text-gray-500">Этот вариант не меняет текущую раскладку.</p>
              ) : (
                <div className="mt-2 divide-y divide-neutral-800 rounded-md border border-neutral-800">
                  {movesByAccount(report.moves).map(([accountName, moves]) => (
                    <div key={accountName} className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 px-3 py-2 text-[11px]">
                      <div className="truncate font-medium text-gray-300">{accountName}</div>
                      <div className="space-y-1">
                        {moves.map((move) => (
                          <div key={move.playerId} className="flex min-w-0 flex-wrap items-center gap-x-2">
                            <span className="font-medium text-gray-100">{move.playerName}</span>
                            <span className={move.kind === "added" ? "text-emerald-300/80" : "text-gray-500"}>{move.from}</span>
                            <ArrowRight size={12} className="text-gray-600" />
                            <span className="text-gray-200">{move.to}</span>
                            {roleChanged(move) && <span className="rounded bg-sky-500/15 px-1.5 py-px text-[9px] text-sky-200">смена роли</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="text-xs font-medium text-gray-200">Рейды в этом варианте</h3>
                <span className="text-[10px] text-gray-600">Конфликты указаны внутри конкретного рейда</span>
              </div>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {report.raidSummaries.map((raid) => (
                  <div key={raid.raidId} className="min-w-0 rounded-md border border-neutral-800 bg-neutral-950/55 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-gray-200">{raid.raidName}</span>
                      <span className="shrink-0 text-[10px] text-gray-500">{raid.gearTargets} на гир / {raid.playerCount}</span>
                    </div>
                    {raidPlayers.get(raid.raidId) && (
                      <div className="mt-1.5"><RaidBuffStrip players={raidPlayers.get(raid.raidId) ?? []} mode={mode} /></div>
                    )}
                    <div className="mt-2 space-y-1 text-[10px] leading-4 text-gray-500">
                      <div className="truncate"><span className="text-gray-600">Т:</span> {raid.tanks.join(", ") || "—"}</div>
                      <div className="truncate"><span className="text-gray-600">Х:</span> {raid.healers.join(", ") || "—"}</div>
                      <div>
                        <span className="text-gray-600">Д:</span> {raid.damagers}
                        {typeof raid.meleeDamagers === "number" && <> · мили {raid.meleeDamagers} · ренж {raid.rangedDamagers ?? 0}{(raid.unknownDamagers ?? 0) > 0 ? ` · не задано ${raid.unknownDamagers}` : ""}</>}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {raid.conflicts.length === 0 ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-300"><ShieldCheck size={10} /> Без конфликтов</span>
                      ) : raid.conflicts.map((conflict) => (
                        <span key={conflict} className="max-w-full break-words rounded border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[9px] leading-4 text-amber-200">{conflict}</span>
                      ))}
                    </div>
                    {(raid.explanations?.length ?? 0) > 0 && (
                      <details className="mt-2 border-t border-neutral-800 pt-2">
                        <summary className="flex cursor-pointer list-none items-center gap-1 text-[9px] font-medium text-sky-300 hover:text-sky-200">
                          <CircleHelp size={11} /> Почему остался перекос
                        </summary>
                        <div className="mt-2 space-y-2">
                          {raid.explanations?.map((explanation) => (
                            <div key={`${explanation.title}:${explanation.detail}`} className="border-l-2 border-sky-500/35 pl-2 text-[9px] leading-4 text-gray-500">
                              <div className="font-medium text-gray-300">{explanation.title}</div>
                              <div className="mt-0.5">{explanation.detail}</div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {(report.rosterWarnings?.length ?? 0) > 0 && (
              <div className="mb-4 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-200"><AlertTriangle size={13} /> Дефицит ростера для полного покрытия</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {report.rosterWarnings?.map((warning) => <span key={warning} className="rounded border border-rose-500/25 bg-black/15 px-1.5 py-0.5 text-[9px] text-rose-200">{warning}</span>)}
                </div>
              </div>
            )}
            {(report.tierCoverageNotes?.length ?? 0) > 0 && (
              <div className="mb-4 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200"><AlertTriangle size={13} /> Покрытие tier-токенами</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {report.tierCoverageNotes?.map((note) => <span key={note} className="rounded border border-amber-500/25 bg-black/15 px-1.5 py-0.5 text-[9px] text-amber-100">{note}</span>)}
                </div>
              </div>
            )}
            {(report.lootTargetNotes?.length ?? 0) > 0 && (
              <div className="mb-4 rounded-md border border-cyan-500/30 bg-cyan-500/[0.07] px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-100"><WandSparkles size={13} /> Получатели важного лута</div>
                <div className="mt-2 space-y-1 text-[10px] leading-4 text-cyan-100/75">
                  {report.lootTargetNotes?.map((note) => <div key={note}>{note}</div>)}
                </div>
              </div>
            )}
            {(report.unavoidableNotes?.length ?? 0) > 0 && (
              <div className="mb-4 rounded-md border border-neutral-700 bg-neutral-950/55 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-300"><ShieldCheck size={13} /> Неизбежные ограничения исходного ростера</div>
                <div className="mt-2 space-y-1 text-[10px] leading-4 text-gray-500">
                  {report.unavoidableNotes?.map((note) => <div key={note}>{note}</div>)}
                </div>
              </div>
            )}
            {report.optimizationAfter.priorities.some((priority) => priority.unassignedLootProfiles > 0) && (
              <div className="mt-3 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] leading-4 text-sky-200">
                Профиль «мили / кастер / дальний физический / хиллер» не задан у части персонажей. Для них оптимизатор учитывает tier и броню, но не пересечение оружия и тринкетов.
              </div>
            )}

            {report.after.readinessWarnings > 0 && (
              <div className="mt-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                В составе остаются персонажи с выбранным сейвом доски: {report.after.readinessWarnings}. Оптимизатор не удаляет их автоматически.
              </div>
            )}

            <details className="mt-4 rounded-md border border-neutral-800 px-3 py-2">
              <summary className="cursor-pointer text-[11px] font-medium text-gray-400 hover:text-gray-200">Подробные метрики (для проверки)</summary>
              <div className="mt-3">
            <div className="grid grid-cols-2 gap-3 border-b border-neutral-800 pb-4 lg:grid-cols-4">
              <div>
                <div className="text-[10px] uppercase text-gray-500">Сводный штраф</div>
                <div className="mt-1 flex items-center gap-2 text-sm text-gray-200"><span className="text-gray-500">{scoreValue(report.currentScore)}</span><ArrowRight size={14} /><span className="font-semibold text-emerald-300">{scoreValue(report.candidateScore)}</span></div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-gray-500">Разброс среднего ilvl</div>
                <div className="mt-1 flex items-center gap-2 text-sm text-gray-200"><span className="text-gray-500">{metricValue(report.before.ilvlSpread)}</span><ArrowRight size={14} /><span>{metricValue(report.after.ilvlSpread)}</span></div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-gray-500">Разброс потребности в гире</div>
                <div className="mt-1 flex items-center gap-2 text-sm text-gray-200"><span className="text-gray-500">{metricValue(report.before.gearNeedSpread)}</span><ArrowRight size={14} /><span>{metricValue(report.after.gearNeedSpread)}</span></div>
              </div>
              {itemLootBefore && itemLootAfter && <div>
                <div className="text-[10px] uppercase text-gray-500">Ожидаемо потеряно предметов</div>
                <div className="mt-1 text-sm text-gray-200">{metricChange(itemLootBefore.wasteRisk, itemLootAfter.wasteRisk)}</div>
                <div className="mt-0.5 text-[9px] text-gray-600">полезно {metricValue(itemLootAfter.expectedUsefulLoot)} из {metricValue(itemLootAfter.expectedDrops)} · {itemLootAfter.selectedBosses} боссов</div>
              </div>}
            </div>

            {trinketProgress && trinketProgress.targetSlots > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-neutral-800 pb-3 text-[10px] text-gray-500">
                <span className="font-medium text-gray-300">Целевые BiS-тринкеты</span>
                <span>Мейны: {trinketProgress.mains.anyVersionSlots}/{trinketProgress.mains.targetSlots} любых версий · {trinketProgress.mains.difficultySlots}/{trinketProgress.mains.targetSlots} {trinketProgress.difficulty}</span>
                <span>Все активные: {trinketProgress.anyVersionSlots}/{trinketProgress.targetSlots} · {trinketProgress.difficultySlots}/{trinketProgress.targetSlots} {trinketProgress.difficulty}</span>
                <span className="text-gray-600">альтернативы в прогресс не входят</span>
              </div>
            )}

            {viabilityBefore && viabilityAfter && (
              <section className="mt-4 border-b border-neutral-800 pb-4">
                <h3 className="mb-2 text-xs font-medium text-gray-200">Жизнеспособность рейдов до распределения лута</h3>
                <div className="grid grid-cols-2 gap-x-5 gap-y-2 lg:grid-cols-4">
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Нет обязательных эффектов</span>{metricChange(viabilityBefore.missingEssentialEffects, viabilityAfter.missingEssentialEffects)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Можно распределить лучше</span>{metricChange(viabilityBefore.avoidableEssentialGaps, viabilityAfter.avoidableEssentialGaps)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Рейды без Bloodlust</span>{metricChange(viabilityBefore.raidsWithoutBloodlust, viabilityAfter.raidsWithoutBloodlust)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Рейды без battle res</span>{metricChange(viabilityBefore.raidsWithoutCombatRes, viabilityAfter.raidsWithoutCombatRes)}</div>
                  {itemLootAfter?.mode === "mythic-progression" && <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Рейды без Gateway</span>{metricChange(viabilityBefore.raidsWithoutDemonicGateway ?? 0, viabilityAfter.raidsWithoutDemonicGateway ?? 0)}</div>}
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Дубли классов танков</span>{metricChange(viabilityBefore.duplicateTanks ?? 0, viabilityAfter.duplicateTanks ?? 0)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Дубли классов хилов</span>{metricChange(viabilityBefore.duplicateHealers ?? 0, viabilityAfter.duplicateHealers ?? 0)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Переполнение мейн-хилами</span>{metricChange(viabilityBefore.mainHealerOverstack ?? 0, viabilityAfter.mainHealerOverstack ?? 0)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Можно покрыть мейн-хилом</span>{metricChange(viabilityBefore.avoidableMainHealerGaps ?? 0, viabilityAfter.avoidableMainHealerGaps ?? 0)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Потеряно мили / ренж покрытий</span>{metricChange(viabilityBefore.avoidableDpsArchetypeGaps ?? 0, viabilityAfter.avoidableDpsArchetypeGaps ?? 0)}</div>
                </div>
              </section>
            )}

            {compositionBefore && compositionAfter && (
              <section className="mt-4 border-b border-neutral-800 pb-4">
                <h3 className="mb-2 text-xs font-medium text-gray-200">{mythicProgression ? "Мета-состав до распределения лута" : "Баланс состава после приоритетов экипировки"}</h3>
                <div className="grid grid-cols-2 gap-x-5 gap-y-2 lg:grid-cols-4">
                  {tierCoverageBefore?.applied !== false && tierCoverageAfter?.applied !== false && <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Дубли tier, все P</span>{metricChange(tierCoverageBefore?.conflicts ?? 0, tierCoverageAfter?.conflicts ?? 0)}</div>}
                  {tierCoverageBefore?.applied !== false && tierCoverageAfter?.applied !== false && <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Потеряно покрытий tier</span>{metricChange(tierCoverageBefore?.avoidableGaps ?? 0, tierCoverageAfter?.avoidableGaps ?? 0)}</div>}
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Не распределено бафов</span>{metricChange(compositionBefore.missingBuffCoverage, compositionAfter.missingBuffCoverage)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Дубли танков</span>{metricChange(compositionBefore.duplicateTanks, compositionAfter.duplicateTanks)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Дубли хилов</span>{metricChange(compositionBefore.duplicateHealers, compositionAfter.duplicateHealers)}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]"><span className="text-gray-500">Разброс мили / ренж</span>{metricChange(compositionBefore.dpsArchetypeDeviation, compositionAfter.dpsArchetypeDeviation)}</div>
                </div>
              </section>
            )}

            <div className="mt-4 overflow-x-auto rounded-md border border-neutral-800">
              <div className="grid min-w-[760px] grid-cols-[100px_80px_repeat(4,minmax(120px,1fr))] bg-neutral-950/70 px-3 py-2 text-[9px] uppercase text-gray-600">
                <span>Этап</span>
                <span>На гир / всего</span>
                <span>{itemFirst ? "BiS-пробелы / потери" : "Tier-конфликты"}</span>
                <span>Полезность предметов</span>
                <span>Покрытие / получатели</span>
                <span>Неизвестные данные</span>
              </div>
              {report.optimizationAfter.priorities.map((afterPriority, index) => {
                const beforePriority = report.optimizationBefore.priorities[index];
                const activeForLoot = afterPriority.activeForLoot ?? afterPriority.priority <= lootPriorityLimit;
                const label = activeForLoot
                  ? (afterPriority.priority === 1 ? "1 · мейны" : `${afterPriority.priority} · первая волна`)
                  : `${afterPriority.priority} · остаточный`;
                return (
                  <div key={afterPriority.priority} className={`grid min-w-[760px] grid-cols-[100px_80px_repeat(4,minmax(120px,1fr))] items-center border-t border-neutral-800 px-3 py-2 text-[11px] ${activeForLoot ? "" : "bg-neutral-950/35"}`}>
                    <span className={`font-medium ${activeForLoot ? "text-gray-300" : "text-gray-600"}`}>{label}</span>
                    <span className="text-gray-500" title={`Одеты и учитываются только для состава: ${afterPriority.gearedCharacters}`}>
                      {`${afterPriority.characters - afterPriority.gearedCharacters} / ${afterPriority.characters}`}
                    </span>
                    {itemFirst
                      ? <span className="flex items-center gap-1.5">
                          {metricChange(beforePriority.itemPrimaryBisGaps ?? 0, afterPriority.itemPrimaryBisGaps ?? 0)}
                          <span className="text-gray-600">/</span>
                          {metricChange(beforePriority.itemMissedDrops ?? 0, afterPriority.itemMissedDrops ?? 0)}
                        </span>
                      : metricChange(beforePriority.tierConflicts, afterPriority.tierConflicts)}
                    {metricIncrease(beforePriority.itemUtility ?? 0, afterPriority.itemUtility ?? 0)}
                    <span className="text-gray-400">{metricValue(afterPriority.itemCoverage ?? 0)} / {metricValue(afterPriority.itemRecipientCapacity ?? 0)}</span>
                    <span className="flex items-center justify-between gap-2 text-gray-500">
                      {metricChange(beforePriority.unknownDataPenalty ?? 0, afterPriority.unknownDataPenalty ?? 0)}
                      {afterPriority.unassignedLootProfiles > 0 && <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-300" title="У этих персонажей не задан профиль лута">не задано: {afterPriority.unassignedLootProfiles}</span>}
                    </span>
                  </div>
                );
              })}
            </div>

              </div>
            </details>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-neutral-800 px-4 py-3">
          <span className="text-[11px] text-gray-500">{readOnly ? "Результат доступен только для просмотра." : "Переставляются персонажи внутри текущей доски; ростер и другие доски сохраняются."}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-neutral-700 px-3 py-2 text-xs text-gray-300 hover:bg-neutral-800">{readOnly ? "Закрыть" : "Отмена"}</button>
            {!readOnly && <button type="button" disabled={!onApply} onClick={() => onApply?.(selected)} className="rounded-md bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40">{report.moves.length === 0 ? "Сохранить результат" : "Применить вариант"}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
