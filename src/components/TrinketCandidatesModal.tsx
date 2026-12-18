import { ArrowRightLeft, Check, LockKeyhole, PackageCheck, X } from "lucide-react";
import { useLayoutEffect, useMemo } from "react";
import type { BoardOptimizationMode, BoardSaveFilter, Player, Raid } from "../store/useRaidStore";
import type { CatalogDifficulty, SeasonLootCatalog } from "../../shared/lootCatalog";
import { buildTrinketCandidateSummaries, type TrinketCandidate } from "../utils/trinketCandidates";
import { difficultyAbbreviation } from "../utils/catalogLootOwnership";
import { CLASS_COLORS, getClassIconUrl } from "../utils/classColors";
import { useModalEscape } from "../hooks/useModalEscape";

interface TrinketCandidatesModalProps {
  open: boolean;
  catalog: SeasonLootCatalog;
  raids: Raid[];
  players: Player[];
  saveFilters: BoardSaveFilter[];
  targetBossIds: string[];
  targetItemIds: string[];
  itemIconUrls?: ReadonlyMap<string, string>;
  mode: BoardOptimizationMode;
  canEditPlayer: (playerId: string) => boolean;
  onSetObtainedDifficulty: (playerId: string, itemId: string, difficulty: CatalogDifficulty | null) => void;
  onClose: () => void;
}

function LootObtainedControl({ candidate, itemId, canEdit, onSetDifficulty }: {
  candidate: TrinketCandidate;
  itemId: string;
  canEdit: boolean;
  onSetDifficulty: (playerId: string, itemId: string, difficulty: CatalogDifficulty | null) => void;
}) {
  if (!canEdit) {
    return candidate.manualDifficulty
      ? <span className="text-[9px] font-semibold text-emerald-300" title={`Вручную: ${candidate.manualDifficulty}`}>{difficultyAbbreviation(candidate.manualDifficulty)}</span>
      : candidate.equippedDifficulty
        ? <span className="flex items-center gap-1 text-[9px] text-emerald-300" title={`Armory по ilvl: ${candidate.equippedDifficulty}`}><Check size={11} />{difficultyAbbreviation(candidate.equippedDifficulty)}</span>
        : null;
  }
  return <span className="flex shrink-0 items-center gap-1">
    {!candidate.manualDifficulty && candidate.equippedDifficulty && (
      <span className="flex items-center gap-1 text-[9px] text-emerald-300" title={`Armory по текущему ilvl: ${candidate.equippedDifficulty}`}><Check size={11} />{difficultyAbbreviation(candidate.equippedDifficulty)}</span>
    )}
    <select
      value={candidate.manualDifficulty ?? ""}
      onChange={(event) => onSetDifficulty(
        candidate.playerId,
        itemId,
        event.target.value ? event.target.value as CatalogDifficulty : null
      )}
      className={`h-5 w-8 border bg-neutral-950 px-0 text-center text-[9px] font-semibold outline-none ${candidate.manualDifficulty ? "border-emerald-500/50 text-emerald-300" : "border-neutral-600 text-gray-300"}`}
      title="Ручная версия предмета"
      aria-label={`Ручная версия ${itemId} у ${candidate.playerName}`}
    >
      <option value="">—</option>
      <option value="Normal">N</option>
      <option value="Heroic">H</option>
      <option value="Mythic">M</option>
    </select>
  </span>;
}

function obtainedStatus(candidate: TrinketCandidate): string | undefined {
  if (candidate.manualDifficulty) return `Вручную отмечена версия ${candidate.manualDifficulty}`;
  if (candidate.equippedDifficulty) return `Armory по текущему ilvl: ${candidate.equippedDifficulty}`;
  return undefined;
}

function playerClassColor(player: Player | undefined): string {
  if (!player) return "#e5e7eb";
  return player.color || (player.class ? CLASS_COLORS[player.class] : "#e5e7eb");
}

function PlayerClassIcon({ player, compact = false }: { player: Player | undefined; compact?: boolean }) {
  const size = compact ? "size-3.5" : "size-[18px]";
  const title = player?.class
    ? `${player.class}${player.specialization ? ` · ${player.specialization}` : ""}`
    : "Класс не задан";
  if (!player?.class) {
    return <span className={`flex ${size} shrink-0 items-center justify-center rounded border border-neutral-600 bg-neutral-900 text-[8px] text-gray-500`} title={title}>?</span>;
  }
  return <img
    src={getClassIconUrl(player.class)}
    alt=""
    aria-hidden
    referrerPolicy="no-referrer"
    title={title}
    className={`${size} shrink-0 rounded border bg-neutral-950 object-cover`}
    style={{ borderColor: playerClassColor(player) }}
  />;
}

function needLabel(candidate: TrinketCandidate, target: CatalogDifficulty): string {
  const progress = `${candidate.bisOwnedSlots}/${candidate.bisTargetSlots}`;
  if (candidate.needKind === "first-copy" || candidate.needKind === "second-copy") {
    return `${progress} → ${Math.min(candidate.bisTargetSlots, candidate.bisOwnedSlots + 1)}/${candidate.bisTargetSlots}`;
  }
  if (candidate.needKind === "rank-upgrade") return `${progress} · BiS↑`;
  if (candidate.needKind === "placeholder") {
    return `врем. ${candidate.filledTrinketSlots}/${candidate.bisTargetSlots} → ${Math.min(candidate.bisTargetSlots, candidate.filledTrinketSlots + 1)}/${candidate.bisTargetSlots}`;
  }
  if (candidate.isAlternative) return `врем. ${candidate.filledTrinketSlots}/${candidate.bisTargetSlots}`;
  if (!candidate.ownedDifficulty) return progress;
  if (candidate.needKind === "upgrade") {
    return `${progress} · ${difficultyAbbreviation(candidate.ownedDifficulty)}→${difficultyAbbreviation(target)}`;
  }
  return `${progress} · ${difficultyAbbreviation(candidate.ownedDifficulty)}`;
}

function TrinketHeading({ name, wowItemId }: { name: string; wowItemId?: number }) {
  if (!wowItemId) return <div className="truncate text-[13px] font-semibold text-fuchsia-200">{name}</div>;
  return <a
    href={`https://www.wowhead.com/item=${wowItemId}`}
    data-wowhead={`item=${wowItemId}`}
    target="_blank"
    rel="noreferrer"
    className="q4 block truncate text-[13px] font-semibold text-fuchsia-200 hover:underline"
    aria-label={`${name}: описание предмета на Wowhead`}
  >
    {name}
  </a>;
}

function TrinketIcon({ name, wowItemId, iconUrl }: { name: string; wowItemId?: number; iconUrl?: string }) {
  if (!iconUrl) return null;
  const image = <img
    src={iconUrl}
    alt=""
    aria-hidden
    referrerPolicy="no-referrer"
    className="size-9 rounded border border-fuchsia-500/35 bg-neutral-950 object-cover"
  />;
  if (!wowItemId) return <span className="shrink-0" title={name}>{image}</span>;
  return <a
    href={`https://www.wowhead.com/item=${wowItemId}`}
    data-wowhead={`item=${wowItemId}`}
    target="_blank"
    rel="noreferrer"
    className="q4 shrink-0"
    aria-label={`${name}: описание предмета на Wowhead`}
  >
    {image}
  </a>;
}

function TrinketCandidateRow({ candidate, player, playersById, itemId, targetDifficulty, canEdit, onSetDifficulty }: {
  candidate: TrinketCandidate;
  player: Player | undefined;
  playersById: ReadonlyMap<string, Player>;
  itemId: string;
  targetDifficulty: CatalogDifficulty;
  canEdit: boolean;
  onSetDifficulty: (playerId: string, itemId: string, difficulty: CatalogDifficulty | null) => void;
}) {
  const needTone = candidate.needKind === "first-copy" || candidate.needKind === "second-copy"
    ? "text-cyan-200"
    : candidate.needKind === "rank-upgrade"
      ? "text-fuchsia-200"
      : candidate.needKind === "placeholder"
        ? "text-gray-300"
        : "text-gray-400";
  const rowTone = candidate.isAlternative
    ? "border-neutral-700 bg-neutral-800/45"
    : candidate.needKind === "complete"
      ? "border-emerald-500/35 bg-emerald-500/[0.08]"
      : candidate.bossLocked
        ? "border-amber-500/40 bg-amber-500/[0.08]"
        : "border-neutral-600 bg-neutral-800/70";
  const accentTone = candidate.isAlternative
    ? "bg-neutral-500"
    : candidate.needKind === "complete"
      ? "bg-emerald-400"
      : candidate.bossLocked
        ? "bg-amber-400"
        : "bg-cyan-400";

  return <div data-trinket-candidate title={obtainedStatus(candidate)} className={`relative overflow-hidden rounded border px-2 py-1.5 pl-2.5 ${rowTone}`}>
    <span className={`absolute inset-y-0 left-0 w-0.5 ${accentTone}`} />
    <div className="flex min-h-5 items-center gap-1.5">
      <PlayerClassIcon player={player} />
      <span className="inline-flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded border border-amber-500/30 bg-amber-500/10 px-1 text-[9px] font-semibold leading-none text-amber-100" title="Приоритет персонажа">P{candidate.priority ?? "?"}</span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-[11px] font-semibold leading-[18px]" style={{ color: playerClassColor(player) }} title={candidate.playerName}>{candidate.playerName}</span>
      <span
        className={`inline-flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded border px-1 text-[9px] font-semibold leading-none ${candidate.isAlternative ? "border-neutral-600 bg-neutral-900/50 text-gray-300" : "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-100"}`}
        title={candidate.isAlternative ? `T${candidate.bisRank}: временная альтернатива с низким весом` : `T${candidate.bisRank}: целевой BiS-тринкет`}
        aria-label={candidate.isAlternative ? `Тринкет T${candidate.bisRank}, временная альтернатива` : `Тринкет T${candidate.bisRank}, целевой BiS`}
      >T{candidate.bisRank}</span>
    </div>
    <div className="mt-1 flex min-h-6 items-center justify-between gap-1.5 border-t border-neutral-600/60 pt-1">
      <span className={`text-[10px] font-semibold ${needTone}`}>{needLabel(candidate, targetDifficulty)}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <LootObtainedControl candidate={candidate} itemId={itemId} canEdit={canEdit} onSetDifficulty={onSetDifficulty} />
        {candidate.bossLocked && <LockKeyhole size={12} className="text-amber-300" aria-label="Есть сейв на босса" />}
      </span>
    </div>
    {!candidate.ownsItem && !candidate.bossLocked && candidate.swapOptions.length > 0 && (
      <div className="mt-1 space-y-1 border-t border-cyan-500/20 pt-1">
        {candidate.swapOptions.map((option) => {
          const swapWithPlayer = playersById.get(option.swapWithPlayerId);
          return <div
              data-trinket-swap
              key={`${option.raidId}-${option.swapWithPlayerId}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 rounded-sm bg-cyan-950/45 px-1.5 py-1 text-[9px] leading-3"
              title={`${candidate.playerName} ↔ ${option.swapWithPlayerName} · ${option.raidName}`}
            >
              <span className="flex min-w-0 items-center gap-1">
                <span className="min-w-0 [overflow-wrap:anywhere]" style={{ color: playerClassColor(player) }}>{candidate.playerName}</span>
                <ArrowRightLeft size={10} className="shrink-0 text-cyan-300" />
                <PlayerClassIcon player={swapWithPlayer} compact />
                <span className="min-w-0 [overflow-wrap:anywhere] font-semibold" style={{ color: playerClassColor(swapWithPlayer) }}>{option.swapWithPlayerName}</span>
              </span>
              <span className="shrink-0 rounded border border-cyan-500/25 bg-neutral-950/45 px-1 py-0.5 font-medium text-cyan-200">{option.raidName}</span>
            </div>;
        })}
      </div>
    )}
  </div>;
}

export function TrinketCandidatesModal({ open, catalog, raids, players, saveFilters, targetBossIds, targetItemIds, itemIconUrls, mode, canEditPlayer, onSetObtainedDifficulty, onClose }: TrinketCandidatesModalProps) {
  const summaries = useMemo(() => buildTrinketCandidateSummaries(
    catalog, raids, players, saveFilters, targetBossIds, targetItemIds, mode
  ), [catalog, raids, players, saveFilters, targetBossIds, targetItemIds, mode]);
  const playersById = useMemo(() => new Map(players.map((player) => [player.id, player])), [players]);

  useLayoutEffect(() => {
    if (!open || summaries.length === 0) return;
    const refresh = () => {
      const wowhead = (window as unknown as { $WowheadPower?: { refreshLinks: () => void } }).$WowheadPower;
      if (typeof wowhead?.refreshLinks === "function") wowhead.refreshLinks();
    };
    refresh();
    const immediate = window.setTimeout(refresh, 0);
    const afterScript = window.setTimeout(refresh, 350);
    return () => {
      window.clearTimeout(immediate);
      window.clearTimeout(afterScript);
    };
  }, [open, summaries.length]);

  useModalEscape(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-2" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex max-h-[94vh] w-full max-w-[1900px] flex-col overflow-hidden border border-neutral-600 bg-neutral-900 shadow-2xl">
        <div className="border-b border-neutral-700 bg-neutral-900 px-5 py-3">
          <div className="flex items-start justify-between gap-4">
            <div><h2 className="text-base font-semibold text-gray-50">Кандидаты на тринкеты</h2><p className="mt-1 text-[11px] text-gray-400">{catalog.name} · {catalog.version} · цель {mode === "normal-split" ? "Normal" : mode === "mythic-progression" ? "Mythic" : "Heroic"} · приоритет персонажей P1 → P8</p></div>
            <button type="button" onClick={onClose} className="p-2 text-gray-400 hover:bg-neutral-800 hover:text-gray-100" title="Закрыть" aria-label="Закрыть"><X size={18} /></button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-neutral-700 pt-2.5 text-[10px] text-gray-300" aria-label="Обозначения сводки тринкетов">
            <span className="flex items-center gap-1.5"><PackageCheck size={13} className="text-emerald-300" />N / H / M — вручную</span>
            <span className="flex items-center gap-1.5"><Check size={13} className="text-emerald-300" />Armory — по ilvl</span>
            <span className="flex items-center gap-1.5"><LockKeyhole size={13} className="text-amber-300" />Сейв на босса</span>
            <span><strong className="font-semibold text-amber-100">P</strong> — приоритет персонажа</span>
            <span><strong className="font-semibold text-fuchsia-200">T1</strong> — BiS · <strong className="font-semibold text-gray-200">T2–T5</strong> — временные альтернативы</span>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto bg-neutral-950/60 p-3 scrollbar-thin">
          {summaries.length === 0 ? (
            <div className="border border-dashed border-neutral-700 px-5 py-12 text-center">
              <div className="text-sm text-gray-300">BiS-тринкеты пока не загружены для этого каталога</div>
              <div className="mt-2 text-[11px] text-gray-400">После загрузки BiS-правил здесь появятся претенденты по каждому сплиту и доступные обмены.</div>
            </div>
          ) : <div className="space-y-2.5">
            {summaries.map((summary) => <section key={summary.item.id} className="rounded-md border border-neutral-700 bg-neutral-900/80">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-700 bg-neutral-800/45 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <TrinketIcon
                    name={summary.item.name}
                    wowItemId={summary.item.wowItemId}
                    iconUrl={summary.item.iconUrl ?? itemIconUrls?.get(summary.item.id)}
                  />
                  <div className="min-w-0"><TrinketHeading name={summary.item.name} wowItemId={summary.item.wowItemId} /><div className="mt-0.5 text-[10px] text-gray-400">{summary.instance} · {summary.bossName} · {summary.difficulty}</div></div>
                  <span className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${summary.targetKind === "alternative" ? "border-neutral-600 bg-neutral-900/50 text-gray-300" : summary.targetKind === "mixed" ? "border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-200" : "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-100"}`} title={summary.targetKind === "alternative" ? "Только временная альтернатива" : summary.targetKind === "mixed" ? "BiS для одних специализаций, альтернатива для других" : "Целевой BiS"}>{summary.targetKind === "alternative" ? "Альтернатива" : summary.targetKind === "mixed" ? "BiS / альт" : "BiS"}</span>
                </div>
                <span className="rounded border border-cyan-500/25 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-100">{summary.raids.reduce((sum, raid) => sum + raid.candidates.filter((candidate) => candidate.needKind !== "complete" && !candidate.isGeared).length, 0)} нужно</span>
              </div>
              <div data-trinket-raid-grid className="grid auto-cols-[minmax(260px,1fr)] grid-flow-col gap-px overflow-x-auto bg-neutral-700 scrollbar-thin">
                {summary.raids.map((raid) => <div key={raid.raidId} className="min-w-0 bg-neutral-900 p-2">
                  <div className="mb-1.5 flex min-h-6 items-center justify-between gap-1 border-b border-neutral-700/70 px-0.5 pb-1.5"><span className="min-w-0 [overflow-wrap:anywhere] text-[10px] font-semibold uppercase text-gray-100">{raid.raidName}</span><span className="shrink-0 text-[9px] font-medium text-gray-400"><strong className="text-cyan-200">{raid.candidates.filter((candidate) => candidate.needKind !== "complete" && !candidate.isGeared).length}</strong> / {raid.candidates.length}</span></div>
                  <div className="space-y-1">
                    {raid.candidates.length === 0 ? <div className="py-3 text-center text-[10px] text-gray-500">Нет претендентов</div> : raid.candidates.map((candidate) => <TrinketCandidateRow
                      key={candidate.playerId}
                      candidate={candidate}
                      player={playersById.get(candidate.playerId)}
                      playersById={playersById}
                      itemId={summary.item.id}
                      targetDifficulty={summary.difficulty}
                      canEdit={canEditPlayer(candidate.playerId)}
                      onSetDifficulty={onSetObtainedDifficulty}
                    />)}
                  </div>
                </div>)}
              </div>
            </section>)}
          </div>}
        </div>
      </div>
    </div>
  );
}
