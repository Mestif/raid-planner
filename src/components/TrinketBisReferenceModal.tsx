import { BookOpen, ExternalLink, Gem, Search, X } from "lucide-react";
import { useLayoutEffect, useMemo, useState } from "react";
import type { CatalogBisRule, CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";
import { CLASS_COLORS, getClassIconUrl, type WowClass } from "../utils/classColors";
import { useModalEscape } from "../hooks/useModalEscape";

interface TrinketBisReferenceModalProps {
  open: boolean;
  catalog: SeasonLootCatalog;
  itemIconUrls?: ReadonlyMap<string, string>;
  onClose: () => void;
}

interface TrinketReferenceItem {
  item: CatalogLootItem;
  rank: CatalogBisRule["rank"];
  bossName: string;
  instance: string;
}

interface TrinketReferenceSpec {
  className: string;
  specialization: string;
  guideUrl?: string;
  items: TrinketReferenceItem[];
}

const CLASS_ORDER: readonly WowClass[] = [
  "Death Knight", "Demon Hunter", "Druid", "Evoker", "Hunter", "Mage", "Monk",
  "Paladin", "Priest", "Rogue", "Shaman", "Warlock", "Warrior"
];

function isWowClass(value: string): value is WowClass {
  return CLASS_ORDER.includes(value as WowClass);
}

function guideUrlFromRules(rules: CatalogBisRule[]): string | undefined {
  for (const rule of rules) {
    const url = rule.notes?.match(/https:\/\/www\.wowhead\.com\/guide\/[^\s]+/)?.[0];
    if (url) return url;
  }
  return undefined;
}

function buildReference(catalog: SeasonLootCatalog): TrinketReferenceSpec[] {
  const sourceByItemId = new Map(catalog.bosses.flatMap((boss) => boss.items
    .filter((item) => item.kind === "trinket")
    .map((item) => [item.id, { item, bossName: boss.name, instance: boss.instance }] as const)));
  const rulesBySpec = new Map<string, { className: string; specialization: string; rules: CatalogBisRule[] }>();

  for (const rule of catalog.bisRules) {
    if (!sourceByItemId.has(rule.itemId)) continue;
    for (const className of rule.classes ?? []) {
      for (const specialization of rule.specializations ?? []) {
        const key = `${className}\u0000${specialization}`;
        const entry = rulesBySpec.get(key) ?? { className, specialization, rules: [] };
        entry.rules.push(rule);
        rulesBySpec.set(key, entry);
      }
    }
  }

  return [...rulesBySpec.values()].map((entry) => {
    const rankByItemId = new Map<string, CatalogBisRule["rank"]>();
    for (const rule of entry.rules) {
      const existing = rankByItemId.get(rule.itemId);
      if (existing == null || rule.rank < existing) rankByItemId.set(rule.itemId, rule.rank);
    }
    const items = [...rankByItemId].flatMap(([itemId, rank]) => {
      const source = sourceByItemId.get(itemId);
      return source ? [{ ...source, rank }] : [];
    }).sort((left, right) => left.rank - right.rank || left.item.name.localeCompare(right.item.name, "en"));
    return {
      className: entry.className,
      specialization: entry.specialization,
      guideUrl: guideUrlFromRules(entry.rules),
      items
    };
  }).sort((left, right) => {
    const leftClassIndex = CLASS_ORDER.indexOf(left.className as WowClass);
    const rightClassIndex = CLASS_ORDER.indexOf(right.className as WowClass);
    return (leftClassIndex < 0 ? CLASS_ORDER.length : leftClassIndex)
      - (rightClassIndex < 0 ? CLASS_ORDER.length : rightClassIndex)
      || left.specialization.localeCompare(right.specialization, "en");
  });
}

function TrinketItem({ entry, iconUrl }: { entry: TrinketReferenceItem; iconUrl?: string }) {
  const { item, rank, bossName } = entry;
  const content = <>
    <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-fuchsia-500/30 bg-neutral-950">
      {iconUrl
        ? <img src={iconUrl} alt="" aria-hidden referrerPolicy="no-referrer" className="size-full object-cover" />
        : <Gem size={15} className="text-fuchsia-300" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[11px] font-semibold text-fuchsia-100" title={item.name}>{item.name}</span>
      <span className="mt-0.5 block truncate text-[9px] text-gray-400" title={`${entry.instance} · ${bossName}`}>{bossName}</span>
    </span>
    <span className={`inline-flex h-5 min-w-[26px] shrink-0 items-center justify-center rounded border px-1 text-[9px] font-semibold ${rank === 1 ? "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-100" : "border-neutral-600 bg-neutral-950/50 text-gray-300"}`}>
      T{rank}
    </span>
  </>;

  if (!item.wowItemId) return <div className="flex min-w-[190px] flex-1 items-center gap-2 border border-neutral-700 bg-neutral-900/70 p-1.5">{content}</div>;
  return <a
    href={`https://www.wowhead.com/item=${item.wowItemId}`}
    data-wowhead={`item=${item.wowItemId}`}
    target="_blank"
    rel="noreferrer"
    className="q4 flex min-w-[190px] flex-1 items-center gap-2 border border-neutral-700 bg-neutral-900/70 p-1.5 hover:border-fuchsia-500/45 hover:bg-neutral-800"
    aria-label={`${item.name}: описание предмета на Wowhead`}
  >{content}</a>;
}

export function TrinketBisReferenceModal({ open, catalog, itemIconUrls, onClose }: TrinketBisReferenceModalProps) {
  const [query, setQuery] = useState("");
  const reference = useMemo(() => buildReference(catalog), [catalog]);
  const normalizedQuery = query.trim().toLocaleLowerCase("ru");
  const visibleSpecs = useMemo(() => reference.filter((entry) => !normalizedQuery || [
    entry.className,
    entry.specialization,
    ...entry.items.map(({ item }) => item.name)
  ].some((value) => value.toLocaleLowerCase("ru").includes(normalizedQuery))), [reference, normalizedQuery]);
  const groupedSpecs = useMemo(() => CLASS_ORDER.flatMap((className) => {
    const specs = visibleSpecs.filter((entry) => entry.className === className);
    return specs.length > 0 ? [{ className, specs }] : [];
  }), [visibleSpecs]);

  useLayoutEffect(() => {
    if (!open) return;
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
  }, [open, catalog.version]);
  useModalEscape(open, onClose);

  if (!open) return null;
  return <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-2" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="flex max-h-[94vh] w-full max-w-[1900px] flex-col overflow-hidden border border-neutral-600 bg-neutral-900 shadow-2xl">
      <header className="border-b border-neutral-700 px-5 py-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded bg-fuchsia-500/10 text-fuchsia-200"><BookOpen size={18} /></span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-gray-50">BiS-тринкеты по специализациям</h2>
              <p className="mt-1 text-[11px] text-gray-400">{catalog.name} · {catalog.version} · {reference.length} специализаций · рейдовый лут</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-gray-400 hover:bg-neutral-800 hover:text-gray-100" title="Закрыть" aria-label="Закрыть"><X size={18} /></button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-neutral-700 pt-3">
          <label className="relative min-w-[260px] flex-1 max-w-[520px]">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Класс, специализация или тринкет" className="h-8 w-full rounded border border-neutral-700 bg-neutral-950 pl-8 pr-3 text-[11px] text-gray-100 outline-none placeholder:text-gray-600 focus:border-fuchsia-500/50" autoFocus />
          </label>
          <span className="text-[10px] text-gray-400"><strong className="text-fuchsia-200">T1</strong> — основной BiS · <strong className="text-gray-200">T2–T5</strong> — временные альтернативы</span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto bg-neutral-950/60 p-3 scrollbar-thin">
        {groupedSpecs.length === 0 ? <div className="border border-dashed border-neutral-700 px-5 py-12 text-center text-sm text-gray-400">Ничего не найдено</div> : (
          <div className="grid grid-cols-1 items-start gap-3 min-[1500px]:grid-cols-2">
            {groupedSpecs.map(({ className, specs }) => {
              const classColor = isWowClass(className) ? CLASS_COLORS[className] : "#d1d5db";
              return <section key={className} className="overflow-hidden rounded-md border border-neutral-700 bg-neutral-900/75">
                <div className="flex items-center gap-2 border-b border-neutral-700 bg-neutral-800/60 px-3 py-2">
                  {isWowClass(className) && <img src={getClassIconUrl(className)} alt="" aria-hidden referrerPolicy="no-referrer" className="size-6 rounded border object-cover" style={{ borderColor: classColor }} />}
                  <h3 className="text-[12px] font-semibold" style={{ color: classColor }}>{className}</h3>
                  <span className="ml-auto text-[9px] text-gray-500">{specs.length} спец.</span>
                </div>
                <div className="hidden grid-cols-[135px_minmax(0,1fr)_minmax(0,1fr)] gap-px bg-neutral-700 text-[9px] font-semibold uppercase text-gray-500 min-[800px]:grid">
                  <div className="bg-neutral-900 px-2.5 py-1.5">Специализация</div>
                  <div className="bg-neutral-900 px-2.5 py-1.5">Основной BiS</div>
                  <div className="bg-neutral-900 px-2.5 py-1.5">Альтернативы</div>
                </div>
                <div className="divide-y divide-neutral-700">
                  {specs.map((spec) => {
                    const primary = spec.items.filter((entry) => entry.rank === 1);
                    const alternatives = spec.items.filter((entry) => entry.rank > 1);
                    return <div key={spec.specialization} className="grid gap-2 p-2.5 min-[800px]:grid-cols-[125px_minmax(0,1fr)_minmax(0,1fr)] min-[800px]:gap-2.5">
                      <div className="flex min-w-0 items-center gap-1.5 self-start min-[800px]:min-h-9">
                        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-gray-100" title={`${spec.specialization} ${className}`}>{spec.specialization}</span>
                        {spec.guideUrl && <a href={spec.guideUrl} target="_blank" rel="noreferrer" className="shrink-0 p-1 text-gray-500 hover:bg-neutral-800 hover:text-fuchsia-200" title={`Wowhead-гайд: ${spec.specialization} ${className}`} aria-label={`Открыть Wowhead-гайд ${spec.specialization} ${className}`}><ExternalLink size={12} /></a>}
                      </div>
                      <div>
                        <div className="mb-1 text-[9px] font-semibold uppercase text-gray-500 min-[800px]:hidden">Основной BiS</div>
                        <div className="flex flex-wrap gap-1.5">{primary.map((entry) => <TrinketItem key={entry.item.id} entry={entry} iconUrl={entry.item.iconUrl ?? itemIconUrls?.get(entry.item.id)} />)}</div>
                      </div>
                      <div>
                        <div className="mb-1 text-[9px] font-semibold uppercase text-gray-500 min-[800px]:hidden">Альтернативы</div>
                        {alternatives.length > 0
                          ? <div className="flex flex-wrap gap-1.5">{alternatives.map((entry) => <TrinketItem key={entry.item.id} entry={entry} iconUrl={entry.item.iconUrl ?? itemIconUrls?.get(entry.item.id)} />)}</div>
                          : <div className="flex min-h-9 items-center text-[10px] text-gray-600">Нет рейдовых альтернатив</div>}
                      </div>
                    </div>;
                  })}
                </div>
              </section>;
            })}
          </div>
        )}
      </div>
    </div>
  </div>;
}
