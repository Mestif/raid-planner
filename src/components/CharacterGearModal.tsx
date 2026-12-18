import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { CheckCircle2, Clock3, Cloud, FileText, Gem, Lock, LockKeyhole, Pencil, RefreshCw, Save, Sparkles, Swords, Trophy, Unlock, X } from "lucide-react";
import type { LootProfile, Player, PlayerCachedGear } from "../store/useRaidStore";
import type { ArmoryItem } from "../services/wowArmory";
import { getLockoutLabel } from "../utils/playerStatus";
import { TIER_PRIORITIES, type TierPriority } from "../utils/classColors";
import {
  ARMOR_LABELS,
  getArmorForClass,
  getTierFamilyCode,
  getTierPriority,
  LOOT_PROFILE_OPTIONS
} from "../utils/playerLoot";
import { dedupeMidnightRaidLockouts } from "../../shared/midnightRaids";
import { cleanGameDisplayString } from "../../shared/armory";
import { useModalEscape } from "../hooks/useModalEscape";

const QUALITY_COLORS: Record<string, string> = {
  common: "#FFFFFF",
  uncommon: "#1EFF00",
  rare: "#0070DD",
  epic: "#A335EE",
  legendary: "#FF8000"
};

const PRIORITY_LABELS: Record<TierPriority, string> = {
  1: "1 · мейн",
  2: "2 · второй",
  3: "3 · третий",
  4: "4 · четвёртый",
  5: "5 · пятый",
  6: "6 · шестой",
  7: "7 · седьмой",
  8: "8 · восьмой"
};

const SLOT_LABELS: Record<string, string> = {
  HEAD: "Голова",
  NECK: "Шея",
  SHOULDER: "Плечи",
  BACK: "Спина",
  CHEST: "Грудь",
  WRIST: "Запястья",
  HANDS: "Кисти",
  WAIST: "Пояс",
  LEGS: "Ноги",
  FEET: "Ступни",
  FINGER_1: "Кольцо 1",
  FINGER_2: "Кольцо 2",
  TRINKET_1: "Аксессуар 1",
  TRINKET_2: "Аксессуар 2",
  MAIN_HAND: "Правая рука",
  OFF_HAND: "Левая рука"
};

/** Quality → Wowhead CSS class (q0–q4), see https://www.wowhead.com/tooltips#wow-item-options */
const WOWHEAD_QUALITY_CLASS: Record<string, string> = {
  common: "q0",
  uncommon: "q1",
  rare: "q2",
  epic: "q3",
  legendary: "q4"
};

function formatRelativeTimestamp(timestamp: number | null | undefined): string {
  if (!timestamp) return "не обновлялось";
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин. назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч. назад`;
  return new Date(timestamp).toLocaleDateString("ru-RU");
}

function formatDuration(milliseconds: number): string {
  if (!milliseconds) return "—";
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatRating(value: number | null | undefined): string {
  return value == null ? "—" : Math.round(value).toLocaleString("ru-RU");
}

function formatRunCount(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return `${count} прохождений`;
  if (last === 1) return `${count} прохождение`;
  if (last >= 2 && last <= 4) return `${count} прохождения`;
  return `${count} прохождений`;
}

function compactStatLabel(display: string, name: string, value: number): string {
  const cleaned = display.replace(/\s+/g, " ").trim();
  if (cleaned) return cleaned;
  return `${value > 0 ? "+" : ""}${value} ${name}`.trim();
}

/** Локальный тултип, если нет itemId для Wowhead. */
function FallbackItemTooltip({
  item,
  anchorRef,
  visible
}: {
  item: ArmoryItem;
  anchorRef: React.RefObject<HTMLDivElement | null>;
  visible: boolean;
}) {
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible || !anchorRef.current) return;
    const update = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      const tooltipEl = tooltipRef.current;
      if (!rect) return;
      const w = tooltipEl?.offsetWidth ?? 200;
      const h = tooltipEl?.offsetHeight ?? 60;
      const pad = 8;
      let left = rect.left + rect.width / 2 - w / 2;
      left = Math.max(pad, Math.min(window.innerWidth - w - pad, left));
      const topAbove = rect.top - h - 8;
      const top = topAbove < pad ? rect.bottom + 8 : topAbove;
      setPosition({ top, left });
    };
    update();
    const t = requestAnimationFrame(update);
    return () => cancelAnimationFrame(t);
  }, [visible, anchorRef]);

  if (!visible) return null;

  const color = QUALITY_COLORS[item.quality] ?? "#FFFFFF";
  return (
    <div
      ref={tooltipRef}
      className="fixed z-[200] rounded border px-3 py-2 shadow-xl pointer-events-none min-w-[180px] max-w-[260px]"
      style={{
        top: position.top,
        left: position.left,
        backgroundColor: "rgba(20, 20, 20, 0.98)",
        borderColor: color,
        borderWidth: "1px"
      }}
    >
      <div className="font-semibold text-[13px] leading-tight" style={{ color }}>{item.name}</div>
      <div className="text-[11px] text-gray-400 mt-0.5">{SLOT_LABELS[item.slot] ?? item.slot}</div>
      <div className="text-[11px] text-gray-300 mt-0.5">Item Level {item.itemLevel}</div>
      {item.upgradeLabel && <div className="mt-0.5 text-[10px] text-amber-300">{item.upgradeLabel}</div>}
      {(item.stats?.length ?? 0) > 0 && (
        <div className="mt-1.5 border-t border-neutral-700 pt-1.5 text-[10px] leading-4 text-gray-300">
          {item.stats?.map((stat) => compactStatLabel(stat.display, stat.name, stat.value)).join(" · ")}
        </div>
      )}
      {(item.enchantments?.length ?? 0) > 0 && (
        <div className="mt-1.5 border-t border-neutral-700 pt-1.5 text-[10px] leading-4 text-cyan-200">
          {item.enchantments?.map(cleanGameDisplayString).filter(Boolean).join(" · ")}
        </div>
      )}
      {(item.sockets?.length ?? 0) > 0 && (
        <div className="mt-1 text-[10px] leading-4 text-fuchsia-200">
          {item.sockets?.join(" · ")}
        </div>
      )}
      {(item.emptySockets?.length ?? 0) > 0 && (
        <div className="mt-1 text-[10px] leading-4 text-amber-200">
          Пустые сокеты: {item.emptySockets?.length}
        </div>
      )}
    </div>
  );
}

const SLOT_ORDER: { key: string; label: string }[] = [
  { key: "HEAD", label: "Голова" },
  { key: "NECK", label: "Шея" },
  { key: "SHOULDER", label: "Плечи" },
  { key: "BACK", label: "Спина" },
  { key: "CHEST", label: "Грудь" },
  { key: "WRIST", label: "Запястья" },
  { key: "HANDS", label: "Кисти" },
  { key: "WAIST", label: "Пояс" },
  { key: "LEGS", label: "Ноги" },
  { key: "FEET", label: "Ступни" },
  { key: "FINGER_1", label: "Кольцо 1" },
  { key: "FINGER_2", label: "Кольцо 2" },
  { key: "TRINKET_1", label: "Аксессуар 1" },
  { key: "TRINKET_2", label: "Аксессуар 2" },
  { key: "MAIN_HAND", label: "Правая рука" },
  { key: "OFF_HAND", label: "Левая рука" }
];

function getItemBySlot(items: ArmoryItem[], slotKey: string): ArmoryItem | undefined {
  const normalized = slotKey.replace(/\s/g, "_").toUpperCase();
  return items.find(
    (i) => (i.slot ?? "").toUpperCase().replace(/\s/g, "_") === normalized
  );
}

/**
 * Ячейка с предметом. Тултипы Wowhead по инструкции:
 * https://www.wowhead.com/tooltips#wow-item-options
 * При наличии itemId — <a href=".../item=ID" data-wowhead="item=ID">, иначе — свой тултип.
 */
/** Берём URL иконки из item (icon или icon_url), только если это валидный http URL. */
function getItemIconUrl(item: ArmoryItem & { icon_url?: string } | undefined): string | null {
  if (!item) return null;
  const raw = (item as { icon?: string; icon_url?: string }).icon ?? (item as { icon_url?: string }).icon_url;
  const url = raw && String(raw).trim();
  return url && url.startsWith("http") ? url : null;
}

function GearCell({ label, item }: { slotKey: string; label: string; item: ArmoryItem | undefined }) {
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [iconError, setIconError] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setIconError(false);
  }, [item?.name, item?.slot]);
  const color = item ? (QUALITY_COLORS[item.quality] ?? "#FFFFFF") : undefined;
  const iconUrl = getItemIconUrl(item);
  const showIcon = Boolean(iconUrl && !iconError);
  const itemId = item?.itemId;
  const useWowhead = itemId != null;
  const wowheadClass = item ? (WOWHEAD_QUALITY_CLASS[item.quality] ?? "q0") : "q0";
  const wowheadHref = itemId != null ? `https://www.wowhead.com/item=${itemId}` : "#";
  const wowheadData = itemId != null
    ? [
        `item=${itemId}`,
        item?.bonusList?.length ? `bonus=${item.bonusList.join(":")}` : "",
        item && item.itemLevel > 0 ? `ilvl=${item.itemLevel}` : ""
      ].filter(Boolean).join("&")
    : undefined;
  const enchantments = (item?.enchantments ?? []).map(cleanGameDisplayString).filter(Boolean);
  const sockets = (item?.sockets ?? []).map(cleanGameDisplayString).filter(Boolean);
  const emptySockets = item?.emptySockets ?? [];
  const statSummary = item?.stats
    ?.filter((stat) => stat.value !== 0 || stat.display)
    .slice(0, 4)
    .map((stat) => compactStatLabel(stat.display, stat.name, stat.value))
    .join(" · ");

  const placeholderBox = (
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-neutral-600 bg-neutral-800/80 text-lg font-bold text-neutral-500"
      style={color ? { borderColor: color } : undefined}
      aria-hidden
    >
      ?
    </div>
  );

  const content = item ? (
    <>
      {showIcon ? (
        <img
          src={iconUrl!}
          alt=""
          className="h-11 w-11 shrink-0 rounded border border-neutral-600 object-cover"
          style={{ borderColor: color }}
          referrerPolicy="no-referrer"
          onError={() => setIconError(true)}
        />
      ) : (
        placeholderBox
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[10px] uppercase text-gray-500">{label}</span>
        <span className="mt-0.5 block text-[11px] font-medium leading-4" style={{ color: color ?? "#fff" }}>{item.name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
          <span className="text-gray-400">Уровень {item.itemLevel}</span>
          {item.upgradeLabel && <span className="text-amber-300">{item.upgradeLabel}</span>}
        </span>
        {statSummary && <span className="mt-0.5 block truncate text-[9px] text-gray-500" title={statSummary}>{statSummary}</span>}
        {(enchantments.length > 0 || sockets.length > 0 || emptySockets.length > 0) && (
          <span className="mt-1 grid gap-0.5 border-t border-neutral-800 pt-1">
            {enchantments.map((enchantment, index) => (
              <span key={`${enchantment}-${index}`} className="flex min-w-0 items-center gap-1.5 text-[10px] leading-4 text-cyan-200" title={enchantment}>
                <Sparkles size={10} className="shrink-0 text-cyan-400" />
                <span className="shrink-0 font-medium uppercase text-cyan-500">Чары</span>
                <span className="truncate text-cyan-100">{enchantment}</span>
              </span>
            ))}
            {sockets.map((socket, index) => (
              <span key={`${socket}-${index}`} className="flex min-w-0 items-center gap-1.5 text-[10px] leading-4 text-fuchsia-200" title={socket}>
                <Gem size={10} className="shrink-0 text-fuchsia-400" />
                <span className="shrink-0 font-medium uppercase text-fuchsia-500">Камень</span>
                <span className="truncate text-fuchsia-100">{socket}</span>
              </span>
            ))}
            {emptySockets.map((socket, index) => (
              <span key={`empty-${socket}-${index}`} className="flex min-w-0 items-center gap-1.5 text-[10px] leading-4 text-amber-200" title={socket}>
                <Gem size={10} className="shrink-0 text-amber-400" />
                <span className="font-medium uppercase text-amber-500">Пустой сокет</span>
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  ) : (
    <span className="text-[11px] text-gray-600">—</span>
  );

  return (
    <div
      ref={anchorRef}
      className="relative flex min-h-[64px] items-center gap-3 rounded-md border border-neutral-700 bg-neutral-900/80 px-2 py-2.5"
      onMouseEnter={() => item && !useWowhead && setTooltipVisible(true)}
      onMouseLeave={() => setTooltipVisible(false)}
    >
      {item && useWowhead ? (
        <a
          href={wowheadHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex min-w-0 flex-1 items-center gap-3 ${wowheadClass}`}
          data-wowhead={wowheadData}
          style={{ color: color ?? "#fff", textDecoration: "none" }}
        >
          {content}
        </a>
      ) : (
        item ? content : <><span className="text-[10px] uppercase text-gray-500">{label}</span><span className="ml-auto text-[11px] text-gray-600">Нет предмета</span></>
      )}
      {item && !useWowhead && (
        <FallbackItemTooltip item={item} anchorRef={anchorRef} visible={tooltipVisible} />
      )}
    </div>
  );
}

function MythicPlusTab({ player }: { player: Player | null }) {
  const profile = player?.mythicPlusProfile ?? null;
  const runs = profile?.runs ?? [];
  const levelTenRuns = runs.filter((run) => run.keystoneLevel >= 10);
  const timedLevelTenRuns = levelTenRuns.filter((run) => run.timed);
  const bestRun = runs.reduce((best, run) => (
    !best || run.keystoneLevel > best.keystoneLevel ? run : best
  ), runs[0]);

  return (
    <section className="p-4">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Рейтинг сезона", value: formatRating(profile?.rating), icon: Trophy, color: "text-violet-300" },
          { label: "Лучший ключ", value: bestRun ? `+${bestRun.keystoneLevel}` : "—", icon: Swords, color: "text-sky-300" },
          { label: "Закрыто +10", value: String(levelTenRuns.length), icon: CheckCircle2, color: "text-emerald-300" },
          { label: "В тайм +10", value: String(timedLevelTenRuns.length), icon: Clock3, color: "text-cyan-300" }
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="flex min-h-[68px] items-center gap-3 rounded-md border border-neutral-700 bg-neutral-950/70 px-3 py-2.5">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-neutral-700 bg-neutral-900 ${color}`}>
              <Icon size={17} />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] uppercase text-gray-500">{label}</span>
              <span className="mt-0.5 block text-xl font-semibold text-gray-100">{value}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-md border border-neutral-700 bg-neutral-950/45">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-800 px-3 py-3">
          <div>
            <h3 className="text-xs font-semibold text-gray-200">Лучшие прохождения текущей недели</h3>
            <p className="mt-1 text-[10px] text-gray-500">
              Blizzard API{profile?.periodId ? ` · период ${profile.periodId}` : ""} · {formatRelativeTimestamp(profile?.updatedAt)}
            </p>
          </div>
          {runs.length > 0 && (
            <span className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-[10px] text-gray-400">
              {formatRunCount(runs.length)}
            </span>
          )}
        </div>

        {!profile ? (
          <div className="px-4 py-12 text-center">
            <Swords size={24} className="mx-auto text-gray-700" />
            <p className="mt-3 text-sm text-gray-400">Данные M+ ещё не загружены</p>
            <p className="mt-1 text-[11px] text-gray-600">Они появятся после следующего обновления Armory.</p>
          </div>
        ) : runs.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <CheckCircle2 size={24} className="mx-auto text-gray-700" />
            <p className="mt-3 text-sm text-gray-400">На этой неделе прохождений нет</p>
            <p className="mt-1 text-[11px] text-gray-600">Blizzard не вернул завершённых Mythic+ ключей для текущего периода.</p>
          </div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[minmax(220px,1fr)_64px_92px_82px_74px_122px] gap-3 border-b border-neutral-800 px-3 py-2 text-[9px] uppercase text-gray-600">
                <span>Подземелье</span><span>Ключ</span><span>Результат</span><span>Время</span><span>Рейтинг</span><span>Закрыт</span>
              </div>
              {runs.map((run, index) => (
                <div
                  key={`${run.dungeonId ?? run.dungeon}-${run.completedAt}-${index}`}
                  className="grid grid-cols-[minmax(220px,1fr)_64px_92px_82px_74px_122px] items-center gap-3 border-b border-neutral-800/80 px-3 py-2.5 text-[11px] last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-gray-200" title={run.dungeon}>{run.dungeon}</div>
                    {run.affixes.length > 0 && (
                      <div className="mt-1 flex min-w-0 gap-1 overflow-hidden">
                        {run.affixes.map((affix, affixIndex) => (
                          <span key={`${affix.id ?? affix.name}-${affixIndex}`} className="truncate rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[9px] text-gray-500" title={affix.name}>
                            {affix.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className={`font-semibold ${run.keystoneLevel >= 10 ? "text-emerald-300" : "text-gray-300"}`}>+{run.keystoneLevel}</span>
                  <span className={run.timed ? "text-emerald-300" : "text-amber-300"}>{run.timed ? "В тайм" : "Закрыт"}</span>
                  <span className="tabular-nums text-gray-300">{formatDuration(run.durationMs)}</span>
                  <span className="tabular-nums text-violet-300">{formatRating(run.mapRating ?? run.rating)}</span>
                  <span className="text-gray-500" title={run.completedAt ? new Date(run.completedAt).toLocaleString("ru-RU") : undefined}>
                    {run.completedAt ? new Date(run.completedAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {profile && runs.length > 0 && (
        <p className="mt-3 text-[10px] leading-4 text-gray-600">
          Blizzard возвращает лучшие прохождения текущего периода. Повторные ключи одного подземелья могут не входить в этот список.
        </p>
      )}
    </section>
  );
}

interface CharacterGearModalProps {
  open: boolean;
  player: Player | null;
  realm: string | null;
  gear: PlayerCachedGear | null;
  accountName?: string;
  seasonName: string;
  canEdit?: boolean;
  onSaveProfile?: (
    playerId: string,
    updates: Pick<Player, "lootPriority" | "isGeared" | "lootProfile" | "lootProfileLocked">
  ) => void;
  onEditCharacter?: (player: Player) => void;
  onEditNotes?: (player: Player) => void;
  onRefreshArmory?: (playerId: string) => void;
  armoryRefreshLoading?: boolean;
  armoryRefreshNextAllowedAt?: number;
  armoryRefreshNow?: number;
  onClose: () => void;
}

export function CharacterGearModal({
  open,
  player,
  realm,
  gear,
  accountName,
  seasonName,
  canEdit = false,
  onSaveProfile,
  onEditCharacter,
  onEditNotes,
  onRefreshArmory,
  armoryRefreshLoading,
  armoryRefreshNextAllowedAt,
  armoryRefreshNow,
  onClose
}: CharacterGearModalProps) {
  const [priority, setPriority] = useState<TierPriority | null>(null);
  const [isGeared, setIsGeared] = useState(false);
  const [lootProfile, setLootProfile] = useState<LootProfile>("unassigned");
  const [lootProfileLocked, setLootProfileLocked] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "mythic-plus">("overview");

  useEffect(() => {
    if (!open || !player) return;
    setPriority(player.lootPriority ?? getTierPriority(player.tierToken));
    setIsGeared(player.isGeared);
    setLootProfile(player.lootProfile);
    setLootProfileLocked(player.lootProfileLocked);
  }, [open, player]);
  useEffect(() => {
    if (open) setActiveTab("overview");
  }, [open, player?.id]);
  useModalEscape(open, onClose);

  // Wowhead power.js: привязка тултипов к ссылкам после появления в DOM (инструкция: https://www.wowhead.com/tooltips)
  useLayoutEffect(() => {
    if (!open || !gear?.items?.length) return;
    const run = () => {
      const wh = (window as unknown as { $WowheadPower?: { refreshLinks: (el?: HTMLElement) => void } }).$WowheadPower;
      if (wh && typeof wh.refreshLinks === "function") wh.refreshLinks();
    };
    run();
    const t1 = setTimeout(run, 0);
    const t2 = setTimeout(run, 350);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [open, gear?.items?.length]);

  if (!open) return null;

  const displayRealm = realm ?? "—";
  const displayIlvl =
    player?.averageItemLevel ?? gear?.averageItemLevel ?? "—";
  const armor = player ? getArmorForClass(player.class) : null;
  const tierFamily = player ? getTierFamilyCode(player.class, player.tierToken) : null;
  const profileChanged = Boolean(player && (
    player.lootPriority !== priority ||
    player.isGeared !== isGeared ||
    player.lootProfile !== lootProfile ||
    player.lootProfileLocked !== lootProfileLocked
  ));
  const displayedLockouts = dedupeMidnightRaidLockouts(player?.raidLockouts ?? []);
  const enchantmentCount = gear?.items.reduce((sum, item) => sum + (item.enchantments?.length ?? 0), 0) ?? 0;
  const socketCount = gear?.items.reduce((sum, item) => sum + (item.sockets?.length ?? 0), 0) ?? 0;
  const emptySocketCount = gear?.items.reduce((sum, item) => sum + (item.emptySockets?.length ?? 0), 0) ?? 0;
  const hasEnhancementMetadata = gear?.items.some((item) => (
    Array.isArray(item.enchantments) || Array.isArray(item.sockets)
  )) ?? false;
  const maximumItemLevel = player?.maximumItemLevel ?? gear?.maximumItemLevel ?? null;
  const tierPieces = player?.tierPieces ?? gear?.tierPieces ?? 0;
  const primarySet = [...(gear?.setBonuses ?? [])]
    .sort((left, right) => right.equippedCount - left.equippedCount)[0];
  const armoryUpdatedAt = player?.armoryUpdatedAt ?? gear?.fetchedAt ?? null;

  const planningFieldClass = "grid grid-rows-[12px_36px_12px] gap-1.5";
  const armoryRefreshRemainingMs = Math.max(
    0,
    (armoryRefreshNextAllowedAt ?? 0) - (armoryRefreshNow ?? Date.now())
  );
  const armoryRefreshWaitMinutes = Math.max(1, Math.ceil(armoryRefreshRemainingMs / 60_000));
  const armoryRefreshDisabled = (
    !player ||
    !realm ||
    armoryRefreshLoading ||
    armoryRefreshRemainingMs > 0
  );
  const armoryRefreshLabel = armoryRefreshLoading
    ? "Обновление..."
    : armoryRefreshRemainingMs > 0
      ? `Через ${armoryRefreshWaitMinutes} мин.`
      : !realm
        ? "Сначала укажите сервер"
        : "Обновить из Армори";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex shrink-0 items-center justify-between overflow-hidden border-b border-neutral-700 px-5 py-4">
          <span className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: player?.color || "#737373" }} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-semibold" style={{ color: player?.color || "#fff" }}>
              {player?.name ?? "Character"}
              </h2>
              {player?.class && <span className="rounded border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 text-[10px] text-gray-400">{player.class}</span>}
            </div>
            <p className="mt-1 text-[11px] text-gray-400">
              {accountName || "Без аккаунта"} · {displayRealm}
              {player?.characterLevel ? ` · ур. ${player.characterLevel}` : ""}
              {player?.guildName ? ` · ${player.guildName}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canEdit && onRefreshArmory && (
              <button
                type="button"
                disabled={armoryRefreshDisabled}
                onClick={() => player && onRefreshArmory(player.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:border-neutral-700 disabled:bg-neutral-800 disabled:text-gray-500"
                title={armoryRefreshLabel}
              >
                <RefreshCw size={13} className={armoryRefreshLoading ? "animate-spin" : ""} />
                {armoryRefreshRemainingMs > 0 ? `${armoryRefreshWaitMinutes} мин.` : "Armory"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ui-modal-close"
              aria-label="Закрыть"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex h-10 shrink-0 items-end gap-1 border-b border-neutral-800 bg-neutral-950/35 px-4" role="tablist" aria-label="Разделы персонажа">
          {[
            { id: "overview" as const, label: "Обзор", icon: Trophy },
            { id: "mythic-plus" as const, label: "M+", icon: Swords }
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-[11px] font-medium transition-colors ${
                activeTab === id
                  ? "border-sky-400 text-sky-200"
                  : "border-transparent text-gray-500 hover:text-gray-300"
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {activeTab === "overview" ? (
          <>
          <div className="grid grid-cols-2 overflow-hidden border-b border-neutral-800 md:grid-cols-3 xl:grid-cols-6">
            {[
              ["Надето", String(displayIlvl)],
              ["Максимум", maximumItemLevel != null ? String(maximumItemLevel) : "—"],
              [`Тир ${seasonName}`, player?.tierPieces != null ? `${player.tierPieces}/5` : "—"],
              ["Специализация", player?.specialization ?? "Не определена"],
              ["Тип брони", armor ? ARMOR_LABELS[armor] : "Не определён"],
              ["Приоритет лута", player?.lootPriority ? `P${player.lootPriority}` : "Не задан"]
            ].map(([label, value]) => (
              <div key={label} className="-mb-px border-b border-r border-neutral-800 px-4 py-3">
                <div className="text-[10px] uppercase text-gray-600">{label}</div>
                <div className="mt-1 truncate text-sm font-medium text-gray-200" title={value}>{value}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-800 bg-neutral-950/45 px-4 py-2.5 text-[10px]">
            <span className={tierPieces >= 2 ? "font-medium text-emerald-300" : "text-gray-600"}>
              2-set {tierPieces >= 2 ? "активен" : `${tierPieces}/2`}
            </span>
            <span className={tierPieces >= 4 ? "font-medium text-emerald-300" : "text-gray-600"}>
              4-set {tierPieces >= 4 ? "активен" : `${tierPieces}/4`}
            </span>
            {primarySet?.name && (
              <span className="max-w-[340px] truncate text-violet-300" title={primarySet.name}>{primarySet.name}</span>
            )}
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <Sparkles size={11} /> Энчанты: {enchantmentCount}
            </span>
            <span className="inline-flex items-center gap-1 text-fuchsia-300">
              <Gem size={11} /> Камни: {socketCount}
            </span>
            {emptySocketCount > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-amber-300">
                <Gem size={11} /> Пустые сокеты: {emptySocketCount}
              </span>
            )}
            <span className="ml-auto inline-flex items-center gap-1 text-gray-500" title={armoryUpdatedAt ? new Date(armoryUpdatedAt).toLocaleString("ru-RU") : undefined}>
              <Cloud size={11} /> Armory: {formatRelativeTimestamp(armoryUpdatedAt)}
            </span>
            {player?.lastLoginAt && (
              <span className="text-gray-500" title={new Date(player.lastLoginAt).toLocaleString("ru-RU")}>
                Последний вход: {formatRelativeTimestamp(player.lastLoginAt)}
              </span>
            )}
          </div>

          <section className="border-b border-neutral-800 px-4 py-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-gray-200">Планирование и приоритет лута</h3>
                <p className="mt-0.5 text-[11px] text-gray-600">Прогресс тира и отметка «Одет» относятся только к сезону {seasonName}.</p>
              </div>
              {canEdit && (
                <div className="flex shrink-0 items-center gap-2">
                  {onEditNotes && <button type="button" onClick={() => player && onEditNotes(player)} className="ui-icon-button" title="Заметки"><FileText size={14} /></button>}
                  {onEditCharacter && <button type="button" onClick={() => player && onEditCharacter(player)} className="ui-icon-button" title="Имя, сервер и класс"><Pencil size={14} /></button>}
                  <button
                    type="button"
                    disabled={!profileChanged || !player || !onSaveProfile}
                    onClick={() => {
                      if (!player || !onSaveProfile) return;
                      onSaveProfile(player.id, { lootPriority: priority, isGeared, lootProfile, lootProfileLocked });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Save size={14} /> Сохранить
                  </button>
                </div>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <label className={planningFieldClass}>
                <span className="ui-field-label">Приоритет лута</span>
                <select disabled={!canEdit} value={priority ?? ""} onChange={(event) => setPriority(event.target.value ? Number(event.target.value) as TierPriority : null)} className="ui-control">
                  <option value="">Не задан</option>
                  {TIER_PRIORITIES.map((value) => <option key={value} value={value}>{PRIORITY_LABELS[value]}</option>)}
                </select>
                <span className="ui-field-help">{tierFamily ? `Tier-категория ${tierFamily} определяется классом` : "Tier-категория появится после выбора класса"}</span>
              </label>
              <div className={planningFieldClass}>
                <span className="ui-field-label">Оружие и тринкеты</span>
                <div className="flex gap-1.5">
                  <select
                    disabled={!canEdit}
                    value={lootProfile}
                    onChange={(event) => {
                      setLootProfile(event.target.value as LootProfile);
                      setLootProfileLocked(true);
                    }}
                    className="ui-control"
                  >
                    {LOOT_PROFILE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setLootProfileLocked((value) => !value)}
                    className={`ui-icon-button ${lootProfileLocked ? "border-amber-500/45 bg-amber-500/10 text-amber-200" : ""}`}
                    title={lootProfileLocked ? "Ручной профиль: Armory не изменяет значение" : "Автопрофиль: Armory может обновить значение"}
                    aria-label={lootProfileLocked ? "Снять лок профиля лута" : "Заблокировать профиль лута"}
                  >
                    {lootProfileLocked ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                </div>
                <span className="ui-field-help">{lootProfileLocked ? "Ручной профиль · защищён от Armory" : `Armory${player?.specialization ? ` · ${player.specialization}` : ""}`}</span>
              </div>
              <label className={planningFieldClass}>
                <span className="ui-field-label">Учёт в оптимизации</span>
                <span className={`flex h-9 items-center gap-2 rounded-md border px-3 transition-colors ${isGeared ? "border-emerald-500/45 bg-emerald-500/10" : "border-neutral-700 bg-neutral-950"}`}>
                  <input type="checkbox" disabled={!canEdit} checked={isGeared} onChange={(event) => setIsGeared(event.target.checked)} className="h-4 w-4 shrink-0 accent-emerald-500" />
                  <span className={`text-xs font-semibold uppercase ${isGeared ? "text-emerald-200" : "text-gray-200"}`}>Одет</span>
                </span>
                <span className="ui-field-help">{isGeared ? "Только состав · без расчёта гира" : "Участвует в приоритетном одевании"}</span>
              </label>
            </div>
            <div className="mt-3 rounded-md border border-neutral-700 bg-neutral-950/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <LockKeyhole size={14} className={player?.lockoutStatus === "clear" ? "text-emerald-300" : "text-amber-300"} />
                <span className="text-xs font-medium text-gray-200">Лок-аут Blizzard API</span>
                <span className="text-[11px] text-gray-500">{player ? getLockoutLabel(player.lockoutStatus) : "—"}</span>
                <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-gray-600">
                  <Cloud size={12} />
                  {player?.lockoutUpdatedAt
                    ? `обновлено ${new Date(player.lockoutUpdatedAt).toLocaleString("ru-RU")}`
                    : "ещё не обновлялось"}
                </span>
              </div>
              {displayedLockouts.length ? (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {displayedLockouts.map((lockout) => (
                    <div key={`${lockout.instance}-${lockout.difficulty}`} className="min-w-0 rounded border border-neutral-800 bg-neutral-900 px-2.5 py-2 text-[11px]">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-gray-300">{lockout.instance} · {lockout.difficulty}</span>
                        <span className="shrink-0 font-semibold text-amber-300">{lockout.killed}/{lockout.total}</span>
                      </div>
                      {(lockout.bossDetails?.length ?? 0) > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {lockout.bossDetails?.map((boss) => (
                            <span
                              key={boss.id ?? boss.name}
                              className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-1 text-[9px] ${
                                boss.killed
                                  ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              }`}
                              title={boss.killed && boss.lastKillAt
                                ? `${boss.name}: убит ${new Date(boss.lastKillAt).toLocaleString("ru-RU")}`
                                : `${boss.name}: доступен`}
                            >
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${boss.killed ? "bg-amber-400" : "bg-emerald-400"}`} />
                              <span className="truncate">{boss.name}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-gray-600">
                  {player?.lockoutUpdatedAt ? "После текущего недельного reset убийств не найдено." : "Обновите Армори, чтобы получить недельный прогресс рейдов."}
                </p>
              )}
            </div>
            {player?.notes && <p className="mt-3 border-l-2 border-neutral-700 pl-3 text-[11px] leading-4 text-gray-400">{player.notes}</p>}
          </section>

          <section className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-gray-200">Экипировка из Армори</h3>
              <div className="flex flex-wrap items-center gap-3 text-[10px] text-gray-600">
                {hasEnhancementMetadata && <span className="inline-flex items-center gap-1 text-cyan-300"><Sparkles size={11} /> Чары и эффекты: {enchantmentCount}</span>}
                {hasEnhancementMetadata && <span className="inline-flex items-center gap-1 text-fuchsia-300"><Gem size={11} /> Камни: {socketCount}</span>}
                <span>Предметы открываются на Wowhead</span>
              </div>
            </div>
          {gear ? (
            <>
              {!hasEnhancementMetadata && (
                <div className="mb-3 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  <RefreshCw size={13} className="shrink-0" />
                  Текущий кэш создан без данных о чарах и камнях. Требуется новое обновление Armory.
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {SLOT_ORDER.map(({ key, label }) => (
                  <GearCell
                    key={key}
                    slotKey={key}
                    label={label}
                    item={getItemBySlot(gear.items, key)}
                  />
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500 text-center py-8">
              Нет данных по экипировке. Они появятся после обновления из Армори администратором.
            </p>
          )}
          </section>
          </>
          ) : (
            <MythicPlusTab player={player} />
          )}
        </div>
      </div>
    </div>
  );
}
