import { useEffect, useMemo, useState } from "react";
import { PackageOpen, Search, Sparkles, X } from "lucide-react";
import type { CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";
import type { BoardOptimizationMode, BoardSaveFilter, Player, Raid } from "../store/useRaidStore";
import { CLASS_COLORS, getClassIconUrl, type TierPriority, type WowClass } from "../utils/classColors";
import {
  buildImportantLootRecipients,
  type ImportantLootRaidRecipients
} from "../utils/importantLootRecipients";
import { useModalEscape } from "../hooks/useModalEscape";

interface ImportantLootRecipientsModalProps {
  open: boolean;
  catalog: SeasonLootCatalog;
  raids: Raid[];
  players: Player[];
  saveFilters: BoardSaveFilter[];
  targetBossIds: string[];
  targetItemIds: string[];
  itemIconUrls?: ReadonlyMap<string, string>;
  mode: BoardOptimizationMode;
  lootPriorityLimit: TierPriority;
  onClose: () => void;
}

const KIND_LABELS = {
  curio: "Омнитокен",
  trinket: "Тринкет",
  tier: "Тир",
  weapon: "Оружие",
  accessory: "Аксессуар",
  armor: "Броня"
} as const;

function classIcon(className: string): string | null {
  return className && className in CLASS_COLORS ? getClassIconUrl(className as WowClass) : null;
}

function profilePreferenceLabel(item: CatalogLootItem): string | null {
  const melee = item.profileWeights?.melee;
  const ranged = item.profileWeights?.ranged;
  return melee != null && ranged != null && melee > ranged ? "приоритет: физ. мили" : null;
}

function raidRecipientSummary(item: CatalogLootItem, raid: ImportantLootRaidRecipients): string {
  const fallback = raid.fallbackPriority != null;
  const prefix = fallback ? `резерв P${raid.fallbackPriority}: ` : "";
  if (item.kind === "trinket") {
    const primary = fallback ? raid.primaryFallbackRecipients : raid.primaryActiveRecipients;
    if (profilePreferenceLabel(item)) {
      const preferred = fallback ? raid.preferredPrimaryFallbackRecipients : raid.preferredPrimaryActiveRecipients;
      return `${prefix}${preferred} приор. · ${primary} BiS`;
    }
    return `${prefix}${primary} BiS`;
  }
  if (item.kind === "curio" || item.kind === "tier") {
    const critical = fallback ? raid.criticalFallbackRecipients : raid.criticalActiveRecipients;
    const total = fallback ? raid.fallbackRecipients : raid.activeRecipients;
    return `${prefix}${critical} до 4-set · ${total} всего`;
  }
  const primary = fallback ? raid.primaryFallbackRecipients : raid.primaryActiveRecipients;
  const total = fallback ? raid.fallbackRecipients : raid.activeRecipients;
  return `${prefix}${primary} BiS · ${total} получ.`;
}

export function ImportantLootRecipientsModal({
  open,
  catalog,
  raids,
  players,
  saveFilters,
  targetBossIds,
  targetItemIds,
  itemIconUrls,
  mode,
  lootPriorityLimit,
  onClose
}: ImportantLootRecipientsModalProps) {
  const [scope, setScope] = useState<"important" | "all">("important");
  const [search, setSearch] = useState("");
  const items = useMemo(() => buildImportantLootRecipients(
    catalog,
    raids,
    players,
    { catalog, saveFilters, mode, targetBossIds, targetItemIds },
    lootPriorityLimit
  ), [catalog, lootPriorityLimit, mode, players, raids, saveFilters, targetBossIds, targetItemIds]);
  const normalizedSearch = search.trim().toLocaleLowerCase("ru");
  const visibleItems = items.filter((entry) =>
    (scope === "all" || entry.important)
    && (!normalizedSearch || `${entry.item.name} ${entry.bossName}`.toLocaleLowerCase("ru").includes(normalizedSearch))
  );

  useEffect(() => {
    if (!open) return;
    setScope("important");
    setSearch("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const power = (window as unknown as { $WowheadPower?: { refreshLinks: () => void } }).$WowheadPower;
      power?.refreshLinks();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, visibleItems.length]);

  useModalEscape(open, onClose);
  if (!open) return null;
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
    <div className="flex h-[92vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl" role="dialog" aria-modal="true" aria-label="Получатели важного лута" onClick={(event) => event.stopPropagation()}>
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-neutral-800 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded bg-cyan-500/10 p-1.5 text-cyan-300"><Sparkles size={16} /></span>
            <h2 className="text-sm font-semibold text-gray-100">Получатели важного лута</h2>
          </div>
          <p className="mt-1 text-[10px] text-gray-500">
            {catalog.season} · {mode === "normal-split" ? "Normal" : mode === "mythic-progression" ? "Mythic" : "Heroic"} · активная волна P1{lootPriorityLimit > 1 ? `–P${lootPriorityLimit}` : ""}
          </p>
        </div>
        <button type="button" onClick={onClose} className="ui-modal-close"><X size={17} /><span className="sr-only">Закрыть</span></button>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-800 bg-neutral-950/35 px-4 py-2">
        <div className="inline-flex h-8 overflow-hidden rounded border border-neutral-700 bg-neutral-950 p-0.5">
          <button type="button" onClick={() => setScope("important")} className={`px-2.5 text-[10px] ${scope === "important" ? "bg-neutral-700 text-gray-100" : "text-gray-500 hover:text-gray-300"}`}>Важные</button>
          <button type="button" onClick={() => setScope("all")} className={`px-2.5 text-[10px] ${scope === "all" ? "bg-neutral-700 text-gray-100" : "text-gray-500 hover:text-gray-300"}`}>Все выбранные</button>
        </div>
        <label className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded border border-neutral-700 bg-neutral-950 px-2 text-gray-500">
          <Search size={13} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Предмет или босс" className="min-w-0 flex-1 bg-transparent text-[11px] text-gray-200 outline-none placeholder:text-gray-600" />
        </label>
        <span className="text-[10px] text-gray-600">{visibleItems.length} из {items.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3 scrollbar-thin">
        <div className="min-w-[980px] space-y-2">
          {visibleItems.map((entry) => {
            const iconUrl = entry.item.iconUrl ?? itemIconUrls?.get(entry.item.id);
            const preferenceLabel = profilePreferenceLabel(entry.item);
            return <section key={`${entry.bossId}:${entry.item.id}`} className="overflow-hidden rounded-md border border-neutral-800 bg-neutral-950/45">
              <div className="flex min-h-12 items-center gap-3 border-b border-neutral-800 bg-neutral-900 px-3 py-2">
                <a href={entry.item.wowItemId ? `https://www.wowhead.com/item=${entry.item.wowItemId}` : "#"} data-wowhead={entry.item.wowItemId ? `item=${entry.item.wowItemId}` : undefined} onClick={(event) => { if (!entry.item.wowItemId) event.preventDefault(); }} className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-neutral-700 bg-neutral-950">
                  {iconUrl ? <img src={iconUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : <PackageOpen size={14} className="text-neutral-500" />}
                </a>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-semibold text-fuchsia-300">{entry.item.name}</div>
                  <div className="mt-0.5 truncate text-[9px] text-gray-500">{entry.bossName} · {KIND_LABELS[entry.item.kind]} · ilvl {entry.itemLevel}</div>
                </div>
                {preferenceLabel && <span className="shrink-0 rounded border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[9px] font-semibold text-sky-200">{preferenceLabel}</span>}
                {entry.guaranteedPerKill != null && <span className="shrink-0 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[9px] font-semibold text-amber-200">{entry.guaranteedPerKill} гарантированно</span>}
              </div>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, entry.raids.length)}, minmax(230px, 1fr))` }}>
                {entry.raids.map((raid, raidIndex) => <div key={raid.raidId} className={raidIndex > 0 ? "border-l border-neutral-800" : ""}>
                  <div className="flex h-8 items-center justify-between border-b border-neutral-800 px-2.5 text-[10px]">
                    <span className="font-semibold text-gray-300">{raid.raidName}</span>
                    <span className={raid.fallbackPriority != null ? "text-amber-300" : raid.activeRecipients > 0 ? "text-cyan-300" : "text-rose-300"}>
                      {raidRecipientSummary(entry.item, raid)}
                    </span>
                  </div>
                  <div className="space-y-1 p-2">
                    {raid.recipients.length === 0 ? <div className="flex h-8 items-center justify-center text-[10px] text-gray-700">Нет получателей</div> : raid.recipients.map((recipient) => {
                      const icon = classIcon(recipient.className);
                      const priorityLabel = recipient.priority ? `P${recipient.priority}` : "без прио";
                      const active = recipient.priority != null
                        && recipient.priority <= lootPriorityLimit
                        && !(recipient.profilePreference === "secondary" && raid.fallbackPriority != null);
                      const fallback = recipient.fallbackTarget;
                      return <div key={recipient.playerId} className={`grid min-h-8 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2 rounded border px-1.5 py-1 ${active ? "border-cyan-500/25 bg-cyan-500/[0.06]" : fallback ? "border-amber-500/25 bg-amber-500/[0.05]" : "border-neutral-800 bg-neutral-900/55"}`}>
                        {icon ? <img src={icon} alt="" className="size-5 rounded-sm object-cover" referrerPolicy="no-referrer" /> : <span className="size-5 rounded-sm border border-neutral-700" />}
                        <div className="min-w-0">
                          <div className="truncate text-[10px] font-semibold" style={{ color: recipient.color || CLASS_COLORS[recipient.className as WowClass] || "#d1d5db" }} title={recipient.name}>{recipient.name}</div>
                          <div className="truncate text-[8px] text-gray-600">{recipient.needLabel}</div>
                        </div>
                        <div className="flex items-center gap-1">
                          {recipient.primaryTarget && <span className="rounded border border-fuchsia-500/35 bg-fuchsia-500/10 px-1 py-0.5 text-[8px] text-fuchsia-200">BiS</span>}
                          {recipient.profilePreference === "secondary" && <span className="rounded border border-sky-500/25 bg-sky-500/[0.07] px-1 py-0.5 text-[8px] text-sky-300">низк. приор.</span>}
                          {recipient.alternativeTarget && <span className="rounded border border-neutral-700 px-1 py-0.5 text-[8px] text-gray-500">{entry.item.kind === "trinket" ? "альт" : "цель"}</span>}
                          {fallback && <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1 py-0.5 text-[8px] text-amber-200">резерв</span>}
                          <span className={`min-w-[26px] rounded border px-1 py-0.5 text-center text-[8px] ${active || fallback ? "border-amber-500/35 bg-amber-500/10 text-amber-200" : "border-neutral-700 text-gray-600"}`}>{priorityLabel}</span>
                        </div>
                      </div>;
                    })}
                  </div>
                </div>)}
              </div>
            </section>;
          })}
          {visibleItems.length === 0 && <div className="py-16 text-center text-xs text-gray-600">Для текущих целей и экипировки получателей не найдено.</div>}
        </div>
      </div>
    </div>
  </div>;
}
