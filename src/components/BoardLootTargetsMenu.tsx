import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown, ChevronRight, Crosshair, Eraser, PackageOpen, Search, X } from "lucide-react";
import type { CatalogBoss, CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";

const ITEM_KIND_LABELS: Record<CatalogLootItem["kind"], string> = {
  armor: "Броня",
  accessory: "Аксессуар",
  weapon: "Оружие",
  trinket: "Тринкет",
  tier: "Тир-комплект",
  curio: "Универсальный тир-токен"
};

const SLOT_LABELS: Record<CatalogLootItem["slot"], string> = {
  head: "Голова",
  neck: "Шея",
  shoulder: "Плечи",
  back: "Спина",
  chest: "Грудь",
  wrist: "Запястья",
  hands: "Кисти",
  waist: "Пояс",
  legs: "Ноги",
  feet: "Ступни",
  finger: "Кольцо",
  trinket: "Тринкет",
  main_hand: "Основная рука",
  off_hand: "Левая рука"
};

const PROFILE_LABELS = {
  tank: "танк",
  melee: "мили",
  caster: "кастер",
  ranged: "физ. ренж",
  healer: "хиллер"
} as const;

function CatalogItemTooltip({ item, boss, iconUrl, anchorRef, visible }: {
  item: CatalogLootItem;
  boss: CatalogBoss;
  iconUrl?: string;
  anchorRef: RefObject<HTMLAnchorElement | null>;
  visible: boolean;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 8, left: 8 });
  const [iconError, setIconError] = useState(false);

  useEffect(() => setIconError(false), [iconUrl]);

  useEffect(() => {
    if (!visible) return;
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = tooltipRef.current?.offsetWidth ?? 320;
      const height = tooltipRef.current?.offsetHeight ?? 180;
      const gap = 10;
      const padding = 8;
      let left = rect.right + gap;
      if (left + width > window.innerWidth - padding) left = rect.left - width - gap;
      left = Math.max(padding, Math.min(window.innerWidth - width - padding, left));
      const top = Math.max(padding, Math.min(window.innerHeight - height - padding, rect.top + rect.height / 2 - height / 2));
      setPosition({ top, left });
    };
    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    document.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchorRef, visible]);

  if (!visible) return null;
  const restrictions = [
    item.armorType,
    item.weaponType,
    item.profiles?.map((profile) => PROFILE_LABELS[profile]).join(" / "),
    item.eligibleClasses?.join(", ")
  ].filter(Boolean);
  return <div
    ref={tooltipRef}
    className="pointer-events-none fixed z-[200] w-[320px] border border-neutral-600 bg-neutral-950 px-3 py-2.5 text-left shadow-2xl"
    style={{ top: position.top, left: position.left }}
    role="tooltip"
  >
    <div className="flex min-w-0 items-center gap-2.5">
      <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden border border-neutral-600 bg-neutral-900">
        {iconUrl && !iconError
          ? <img src={iconUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setIconError(true)} />
          : <PackageOpen size={19} className="text-neutral-500" aria-hidden />}
      </div>
      <div className="min-w-0">
        <div className="text-[13px] font-semibold leading-4 text-fuchsia-300">{item.name}</div>
        <div className="mt-1 text-[10px] text-gray-400">{ITEM_KIND_LABELS[item.kind]} · {SLOT_LABELS[item.slot]}</div>
      </div>
    </div>
    {restrictions.length > 0 && <div className="mt-1 text-[10px] leading-4 text-gray-300">{restrictions.join(" · ")}</div>}
    <div className="mt-2 border-t border-neutral-800 pt-2">
      <div className="text-[9px] uppercase text-gray-600">Источник</div>
      <div className="mt-0.5 text-[11px] text-gray-300">{boss.instance} · {boss.name}</div>
    </div>
    <div className="mt-2 grid grid-cols-3 gap-1 border-t border-neutral-800 pt-2 text-center">
      {(["Normal", "Heroic", "Mythic"] as const).map((difficulty) => <div key={difficulty}>
        <div className="text-[8px] uppercase text-gray-600">{difficulty}</div>
        <div className="mt-0.5 text-[11px] font-semibold text-gray-200">{boss.itemLevel[difficulty]}</div>
      </div>)}
    </div>
  </div>;
}

function CatalogLootItemOption({ item, boss, iconUrl, wowItemId, selected, canEdit, onToggle }: {
  item: CatalogLootItem;
  boss: CatalogBoss;
  iconUrl?: string;
  wowItemId?: number;
  selected: boolean;
  canEdit: boolean;
  onToggle: () => void;
}) {
  const [fallbackVisible, setFallbackVisible] = useState(false);
  const [iconError, setIconError] = useState(false);
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const hasWowheadTooltip = wowItemId != null;
  useEffect(() => setIconError(false), [iconUrl]);
  return <>
    <a
      ref={anchorRef}
      href={hasWowheadTooltip ? `https://www.wowhead.com/item=${wowItemId}` : "#"}
      data-wowhead={hasWowheadTooltip ? `item=${wowItemId}` : undefined}
      role="menuitemcheckbox"
      aria-checked={selected}
      aria-disabled={!canEdit}
      onClick={(event) => {
        event.preventDefault();
        if (canEdit) onToggle();
      }}
      onMouseEnter={() => { if (!hasWowheadTooltip) setFallbackVisible(true); }}
      onMouseLeave={() => setFallbackVisible(false)}
      onFocus={() => { if (!hasWowheadTooltip) setFallbackVisible(true); }}
      onBlur={() => setFallbackVisible(false)}
      className="flex min-h-7 w-full items-center gap-2 px-1 text-left hover:bg-neutral-900 aria-disabled:cursor-default"
    >
      <span className={`flex size-3.5 shrink-0 items-center justify-center border ${selected ? "border-amber-400 bg-amber-400 text-black" : "border-neutral-700"}`}>{selected && <Check size={9} strokeWidth={3} />}</span>
      <span className="flex size-[18px] shrink-0 items-center justify-center overflow-hidden rounded-sm border border-neutral-700 bg-neutral-900">
        {iconUrl && !iconError
          ? <img src={iconUrl} alt="" aria-hidden className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setIconError(true)} />
          : <PackageOpen size={10} className="text-neutral-500" aria-hidden />}
      </span>
      <span className="truncate text-[10px] text-gray-400">{item.name}</span>
      <span className="ml-auto min-w-[62px] shrink-0 border-l border-neutral-800 pl-2 text-right text-[9px] font-medium text-gray-300">{ITEM_KIND_LABELS[item.kind]}</span>
    </a>
    {!hasWowheadTooltip && <CatalogItemTooltip item={item} boss={boss} iconUrl={iconUrl} anchorRef={anchorRef} visible={fallbackVisible} />}
  </>;
}

interface BoardLootTargetsMenuProps {
  catalog: SeasonLootCatalog;
  itemIconUrls?: ReadonlyMap<string, string>;
  itemWowIds?: ReadonlyMap<string, number>;
  bossIds: string[];
  itemIds: string[];
  canEdit: boolean;
  onChange: (bossIds: string[], itemIds: string[]) => void;
}

export function BoardLootTargetsMenu({ catalog, itemIconUrls, itemWowIds, bossIds, itemIds, canEdit, onChange }: BoardLootTargetsMenuProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedBossIds, setExpandedBossIds] = useState<Set<string>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const catalogBossIds = useMemo(() => new Set(catalog.bosses.map((boss) => boss.id)), [catalog.bosses]);
  const catalogItemIds = useMemo(() => new Set(catalog.bosses.flatMap((boss) => boss.items.map((item) => item.id))), [catalog.bosses]);
  const currentBossIds = useMemo(() => bossIds.filter((id) => catalogBossIds.has(id)), [bossIds, catalogBossIds]);
  const currentItemIds = useMemo(() => itemIds.filter((id) => catalogItemIds.has(id)), [itemIds, catalogItemIds]);
  const preservedBossIds = useMemo(() => bossIds.filter((id) => !catalogBossIds.has(id)), [bossIds, catalogBossIds]);
  const preservedItemIds = useMemo(() => itemIds.filter((id) => !catalogItemIds.has(id)), [itemIds, catalogItemIds]);
  const selectedBosses = useMemo(() => new Set(currentBossIds), [currentBossIds]);
  const selectedItems = useMemo(() => new Set(currentItemIds), [currentItemIds]);
  const targetCount = currentBossIds.length + currentItemIds.length;
  const normalizedSearch = search.trim().toLocaleLowerCase("ru");

  const grouped = useMemo(() => {
    const groups = new Map<string, typeof catalog.bosses>();
    for (const boss of catalog.bosses) {
      const bossMatches = !normalizedSearch || `${boss.instance} ${boss.name}`.toLocaleLowerCase("ru").includes(normalizedSearch);
      const items = boss.items.filter((item) => !normalizedSearch || item.name.toLocaleLowerCase("ru").includes(normalizedSearch));
      if (!bossMatches && items.length === 0) continue;
      const visibleBoss = bossMatches ? boss : { ...boss, items };
      const list = groups.get(boss.instance) ?? [];
      list.push(visibleBoss);
      groups.set(boss.instance, list);
    }
    return [...groups.entries()];
  }, [catalog.bosses, normalizedSearch]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const power = (window as unknown as { $WowheadPower?: { refreshLinks: () => void } }).$WowheadPower;
      power?.refreshLinks();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [catalog, expandedBossIds, itemWowIds, open, normalizedSearch]);

  const toggleBoss = (bossId: string) => {
    if (!canEdit) return;
    const next = selectedBosses.has(bossId) ? currentBossIds.filter((id) => id !== bossId) : [...currentBossIds, bossId];
    onChange([...preservedBossIds, ...next], itemIds);
  };
  const toggleItem = (itemId: string) => {
    if (!canEdit) return;
    const next = selectedItems.has(itemId) ? currentItemIds.filter((id) => id !== itemId) : [...currentItemIds, itemId];
    onChange(bossIds, [...preservedItemIds, ...next]);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] transition-colors ${targetCount > 0 ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-100" : "border-neutral-700 bg-neutral-900 text-gray-400 hover:text-gray-200"}`}
        title="Выбрать целевых боссов и предметы"
      >
        <Crosshair size={12} />
        <span>{targetCount > 0 ? `Цели: ${currentBossIds.length} б. · ${currentItemIds.length} пр.` : "Лут: весь рейд"}</span>
        <ChevronDown size={11} className={open ? "rotate-180" : ""} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-[440px] max-w-[calc(100vw-2rem)] border border-neutral-700 bg-neutral-950 shadow-2xl" role="menu">
          <div className="flex h-11 items-center justify-between border-b border-neutral-800 px-3">
            <div><div className="text-[11px] font-semibold text-gray-100">Цели доски</div><div className="text-[9px] text-gray-500">{catalog.season} · {catalog.version}</div></div>
            <div className="flex items-center gap-1">
              {canEdit && targetCount > 0 && <button type="button" onClick={() => onChange(preservedBossIds, preservedItemIds)} className="p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-red-300" title="Очистить цели сезона" aria-label="Очистить цели сезона"><Eraser size={13} /></button>}
              <button type="button" onClick={() => setOpen(false)} className="p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title="Закрыть" aria-label="Закрыть"><X size={13} /></button>
            </div>
          </div>
          <div className="border-b border-neutral-800 p-2">
            <label className="flex h-8 items-center gap-2 border border-neutral-700 bg-neutral-900 px-2 text-gray-500">
              <Search size={13} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Босс или предмет" className="min-w-0 flex-1 bg-transparent text-[11px] text-gray-200 outline-none placeholder:text-gray-600" />
            </label>
          </div>
          <div className="max-h-[430px] overflow-y-auto scrollbar-thin">
            {grouped.map(([instance, bosses]) => (
              <section key={instance} className="border-b border-neutral-800 last:border-0">
                <div className="sticky top-0 z-10 bg-neutral-950 px-3 py-2 text-[9px] font-semibold uppercase text-gray-500">{instance}</div>
                {bosses.map((boss) => {
                  const expanded = normalizedSearch.length > 0 || expandedBossIds.has(boss.id);
                  const bossSelected = selectedBosses.has(boss.id);
                  return <div key={boss.id} className="border-t border-neutral-900">
                    <div className="flex h-9 items-center gap-1 px-2">
                      <button type="button" onClick={() => setExpandedBossIds((current) => { const next = new Set(current); if (next.has(boss.id)) next.delete(boss.id); else next.add(boss.id); return next; })} className="p-1 text-gray-600 hover:text-gray-300" title={expanded ? "Скрыть предметы" : "Показать предметы"} aria-label={expanded ? "Скрыть предметы" : "Показать предметы"}>{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
                      <button type="button" disabled={!canEdit} onClick={() => toggleBoss(boss.id)} role="menuitemcheckbox" aria-checked={bossSelected} className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default">
                        <span className={`flex size-4 shrink-0 items-center justify-center border ${bossSelected ? "border-cyan-400 bg-cyan-400 text-black" : "border-neutral-600 bg-neutral-900"}`}>{bossSelected && <Check size={11} strokeWidth={3} />}</span>
                        <span className="truncate text-[11px] text-gray-200">{boss.name}</span><span className="ml-auto text-[9px] text-gray-600">{boss.items.length}</span>
                      </button>
                    </div>
                    {expanded && <div className="border-t border-neutral-900 bg-neutral-950/70 py-1 pl-10 pr-2">
                      {boss.items.map((item) => {
                        const selected = selectedItems.has(item.id);
                        return <CatalogLootItemOption
                          key={item.id}
                          item={item}
                          boss={boss}
                          iconUrl={item.iconUrl ?? itemIconUrls?.get(item.id)}
                          wowItemId={item.wowItemId ?? itemWowIds?.get(item.id)}
                          selected={selected}
                          canEdit={canEdit}
                          onToggle={() => toggleItem(item.id)}
                        />;
                      })}
                    </div>}
                  </div>;
                })}
              </section>
            ))}
            {grouped.length === 0 && <div className="px-3 py-8 text-center text-[11px] text-gray-500">Ничего не найдено</div>}
          </div>
        </div>
      )}
    </div>
  );
}
