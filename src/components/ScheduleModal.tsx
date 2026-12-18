import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { CalendarDays, Coffee, Copy, Moon, Plus, Save, Trash2, X } from "lucide-react";
import type { Raid, RaidBoardTab } from "../store/useRaidStore";
import { fetchSchedule, getScheduleDayIndex, saveSchedule, SCHEDULE_DAY_NAMES } from "../utils/api";
import { useModalEscape } from "../hooks/useModalEscape";
import {
  blocksToScheduleCells,
  countScheduleCells,
  DAY_MINUTES,
  DEFAULT_RAID_MINUTES,
  formatDuration,
  formatScheduleRange,
  formatScheduleTime,
  groupScheduleDay,
  layoutScheduleDay,
  mergeBlockIntoDay,
  popularScheduleRanges,
  replaceBlockInDay,
  SCHEDULE_MAX_CELLS_PER_DAY,
  scheduleAxis,
  withBlockKey,
  type ScheduleBlock,
  type ScheduleRange
} from "../utils/schedule";

const DAYS = SCHEDULE_DAY_NAMES;
const SHORT_DAYS = ["Ср", "Чт", "Пт", "Сб", "Вс", "Пн", "Вт"] as const;
const HOUR_PX = 44;
const STEP = 30;
const MAX_END = DAY_MINUTES + 6 * 60;

type Tone = "mythic" | "heroic" | "normal" | "forever" | "party" | "none";

const TONES: Record<Tone, { block: string; dot: string; label: string }> = {
  mythic: { block: "border-orange-400/60 border-l-orange-400 bg-orange-500/[0.14] text-orange-50", dot: "bg-orange-400", label: "Мифик" },
  heroic: { block: "border-violet-400/60 border-l-violet-400 bg-violet-500/[0.16] text-violet-50", dot: "bg-violet-400", label: "Героик" },
  normal: { block: "border-emerald-400/60 border-l-emerald-400 bg-emerald-500/[0.14] text-emerald-50", dot: "bg-emerald-400", label: "Нормал" },
  forever: { block: "border-amber-300/60 border-l-amber-300 bg-amber-400/[0.14] text-amber-50", dot: "bg-amber-300", label: "WoW Forever" },
  party: { block: "border-sky-400/60 border-l-sky-400 bg-sky-500/[0.14] text-sky-50", dot: "bg-sky-400", label: "Группы" },
  none: { block: "border-slate-400/40 border-l-slate-400 bg-slate-500/[0.14] text-slate-100", dot: "bg-slate-400", label: "Рейдовое время" }
};

const HATCH = {
  backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,0.045) 0 6px, transparent 6px 12px)"
};

function boardTone(board: RaidBoardTab | undefined): Tone {
  if (!board) return "none";
  if (board.game === "forever") return "forever";
  if (board.kind === "party") return "party";
  if (board.optimizationMode === "mythic-progression") return "mythic";
  if (board.optimizationMode === "normal-split") return "normal";
  return "heroic";
}

const emptyWeek = (): ScheduleBlock[][] => Array.from({ length: DAYS.length }, () => []);

function newRaidBlock(range: ScheduleRange): ScheduleBlock {
  return withBlockKey({ key: "", kind: "raid", range, inferred: false, raidIds: [], note: "" });
}

function clampRange(range: ScheduleRange): ScheduleRange {
  const duration = Math.max(STEP, Math.min(range.end - range.start, 18 * 60));
  const start = Math.max(0, Math.min(range.start, DAY_MINUTES - STEP));
  return { start, end: Math.min(start + duration, MAX_END) };
}

function minutesLabel(minutes: number): string {
  return minutes > DAY_MINUTES ? `${formatScheduleTime(minutes)} (ночью)` : formatScheduleTime(minutes);
}

/** End times after the start: up to 12 hours, plus the current end if it is longer. */
function endOptions(range: ScheduleRange | null): number[] {
  const start = range?.start ?? 19 * 60;
  const last = Math.min(MAX_END, start + 12 * 60);
  const options = Array.from({ length: (last - start) / STEP }, (_, index) => start + (index + 1) * STEP);
  if (range && !options.includes(range.end)) options.push(range.end);
  return options.sort((a, b) => a - b);
}

function dayCountLabel(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return `${count} дней`;
  if (last === 1) return `${count} день`;
  if (last >= 2 && last <= 4) return `${count} дня`;
  return `${count} дней`;
}

interface ScheduleModalProps {
  open: boolean;
  onClose: () => void;
  readOnly: boolean;
  boards: RaidBoardTab[];
  raids: Raid[];
}

interface DragState {
  day: number;
  key: string;
  mode: "move" | "resize";
  originY: number;
  origin: ScheduleRange;
  current: ScheduleRange;
  moved: boolean;
}

export function ScheduleModal({ open, onClose, readOnly, boards, raids }: ScheduleModalProps) {
  const [days, setDays] = useState<ScheduleBlock[][]>(emptyWeek());
  const [selected, setSelected] = useState<{ day: number; key: string } | null>(null);
  const [focusDay, setFocusDay] = useState(() => getScheduleDayIndex(new Date()));
  const [targetDays, setTargetDays] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [hover, setHover] = useState<{ day: number; minutes: number } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const raidsById = useMemo(() => new Map(raids.map((raid) => [raid.id, raid])), [raids]);
  const boardsById = useMemo(() => new Map(boards.map((board) => [board.id, board])), [boards]);
  const today = getScheduleDayIndex(now);
  const editable = !readOnly;

  const requestClose = useCallback(() => {
    if (editable && dirty && !window.confirm("Закрыть редактор без сохранения изменений?")) return;
    onClose();
  }, [dirty, editable, onClose]);

  useEffect(() => {
    if (!open) return;
    const current = getScheduleDayIndex(new Date());
    setFocusDay(current);
    setSelected(null);
    setTargetDays([]);
    setSaveError(null);
    setDirty(false);
    setLoading(true);
    fetchSchedule()
      // A legacy "перерыв" without time gets the gap it currently sits in, so it stays put when neighbours move.
      .then((schedule) => setDays(Array.from({ length: DAYS.length }, (_, index) => groupScheduleDay(schedule?.cells?.[index] ?? [])
        .map((block) => block.inferred ? withBlockKey({ ...block, inferred: false }) : block))))
      .catch(() => setDays(emptyWeek()))
      .finally(() => setLoading(false));
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [open]);

  useModalEscape(open, () => {
    if (selected) setSelected(null);
    else requestClose();
  });

  const axis = useMemo(() => scheduleAxis(days), [days]);
  const presets = useMemo(() => popularScheduleRanges(days), [days]);
  const weekDates = useMemo(() => {
    const start = new Date(now);
    start.setHours(12, 0, 0, 0);
    start.setDate(start.getDate() - today);
    return DAYS.map((_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
    });
  }, [now, today]);

  const selectedBlock = selected ? days[selected.day]?.find((block) => block.key === selected.key) ?? null : null;

  const raidInfo = (raidId: string) => {
    const raid = raidsById.get(raidId);
    if (!raid) return null;
    const board = boardsById.get(raid.tier);
    const members = [...raid.tanks, ...raid.damagers, ...raid.healers].filter(Boolean).length;
    return { raid, board, tone: boardTone(board), members };
  };

  const blockTone = (block: ScheduleBlock): Tone => {
    const first = block.raidIds.map(raidInfo).find(Boolean);
    return first ? first.tone : "none";
  };

  const usedTones = useMemo(() => {
    const tones = new Set<Tone>();
    for (const block of days.flat()) {
      if (block.kind !== "raid") continue;
      const linked = block.raidIds.map((raidId) => boardTone(boardsById.get(raidsById.get(raidId)?.tier ?? ""))).filter((tone) => tone !== "none");
      if (linked.length === 0) tones.add("none");
      linked.forEach((tone) => tones.add(tone));
    }
    return [...tones];
  }, [boardsById, days, raidsById]);

  const commit = (updater: (previous: ScheduleBlock[][]) => ScheduleBlock[][]) => {
    setDays(updater);
    setDirty(true);
    setSaveError(null);
  };

  const selectBlock = (day: number, key: string) => {
    setSelected({ day, key });
    setFocusDay(day);
    setTargetDays([]);
  };

  const updateBlock = (day: number, key: string, patch: Partial<ScheduleBlock>) => {
    const block = days[day]?.find((item) => item.key === key);
    if (!block) return;
    const result = replaceBlockInDay(days[day], key, { ...block, ...patch });
    commit((previous) => previous.map((row, index) => index === day ? result.day : row));
    if (selected?.day === day && selected.key === key) setSelected({ day, key: result.key });
  };

  const addBlock = (day: number, range: ScheduleRange) => {
    const block = newRaidBlock(clampRange(range));
    commit((previous) => previous.map((row, index) => index === day ? mergeBlockIntoDay(row, block) : row));
    selectBlock(day, block.key);
  };

  const addBlockAt = (day: number, start: number) => {
    const end = Math.min(start + DEFAULT_RAID_MINUTES, Math.max(DAY_MINUTES, start + 60));
    addBlock(day, { start, end });
  };

  const addDefaultBlock = (day: number) => {
    const taken = days[day].map((block) => block.range).filter(Boolean) as ScheduleRange[];
    const preset = presets.find((range) => !taken.some((item) => item.start === range.start && item.end === range.end));
    addBlock(day, preset ?? { start: 19 * 60, end: 22 * 60 });
  };

  const removeBlock = (day: number, key: string) => {
    commit((previous) => previous.map((row, index) => index === day ? row.filter((block) => block.key !== key) : row));
    setSelected(null);
  };

  const repeatBlock = (day: number, block: ScheduleBlock, targets: number[]) => {
    const copy = withBlockKey({ ...block, inferred: false });
    commit((previous) => previous.map((row, index) => targets.includes(index) && index !== day ? mergeBlockIntoDay(row, copy) : row));
    setTargetDays([]);
  };

  const copyDay = (day: number, targets: number[]) => {
    commit((previous) => previous.map((row, index) =>
      targets.includes(index) && index !== day ? previous[day].map((block) => ({ ...block, raidIds: [...block.raidIds] })) : row
    ));
    setTargetDays([]);
  };

  const setDayOff = (day: number) => {
    commit((previous) => previous.map((row, index) => index === day
      ? [withBlockKey({ key: "", kind: "off", range: null, inferred: false, raidIds: [], note: "" })]
      : row));
    setSelected(null);
  };

  const clearDay = (day: number) => {
    commit((previous) => previous.map((row, index) => index === day ? [] : row));
    setSelected(null);
  };

  const handleSave = async () => {
    if (!editable) return;
    const overfull = days.findIndex((day) => countScheduleCells(day) > SCHEDULE_MAX_CELLS_PER_DAY);
    if (overfull >= 0) {
      setSaveError(`${DAYS[overfull]}: больше ${SCHEDULE_MAX_CELLS_PER_DAY} записей (каждый рейд в событии — отдельная запись). Уберите часть рейдов или событий.`);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const ok = await saveSchedule({ cells: days.map(blocksToScheduleCells) });
    setSaving(false);
    if (ok) {
      setDirty(false);
      onClose();
    } else {
      setSaveError("Не удалось сохранить расписание. Проверьте соединение с сервером.");
    }
  };

  // Drag a block to move it, drag its bottom edge to change the end. Snaps to 30 minutes.
  const startDrag = (event: ReactPointerEvent<HTMLElement>, day: number, block: ScheduleBlock, mode: DragState["mode"]) => {
    if (!editable || !block.range || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const state: DragState = { day, key: block.key, mode, originY: event.clientY, origin: block.range, current: block.range, moved: false };
    dragRef.current = state;
    setDrag(state);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state) return;
    const delta = Math.round(((event.clientY - state.originY) / HOUR_PX) * 60 / STEP) * STEP;
    const current = state.mode === "move"
      ? clampRange({ start: state.origin.start + delta, end: state.origin.end + delta })
      : clampRange({ start: state.origin.start, end: Math.max(state.origin.start + STEP, state.origin.end + delta) });
    const next = { ...state, current, moved: state.moved || delta !== 0 };
    dragRef.current = next;
    setDrag(next);
  };

  const endDrag = () => {
    const state = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!state) return;
    if (!state.moved) {
      selectBlock(state.day, state.key);
      return;
    }
    const block = days[state.day]?.find((item) => item.key === state.key);
    if (!block) return;
    const result = replaceBlockInDay(days[state.day], state.key, { ...block, range: state.current, inferred: false });
    commit((previous) => previous.map((row, index) => index === state.day ? result.day : row));
    selectBlock(state.day, result.key);
  };

  const raidNameLine = (raidId: string, showBoard = true) => {
    const info = raidInfo(raidId);
    if (!info) return null;
    return (
      <span key={raidId} className="flex min-w-0 items-center gap-1 text-[11px] leading-4">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONES[info.tone].dot}`} />
        <span className="shrink-0 font-medium">{info.raid.name}</span>
        {showBoard && <span className="min-w-0 truncate text-[10px] opacity-60">{info.board?.name ?? ""}</span>}
        <span className="ml-auto shrink-0 pl-1 text-[10px] tabular-nums opacity-70" title="Персонажей в рейде">{info.members}</span>
      </span>
    );
  };

  /** One board for the whole block: its name once under the time, raids without it. */
  const singleBoardName = (block: ScheduleBlock): string | null => {
    const boardIds = new Set(block.raidIds.map((raidId) => raidsById.get(raidId)?.tier).filter(Boolean));
    if (boardIds.size !== 1) return null;
    return boardsById.get([...boardIds][0] as string)?.name ?? null;
  };

  const blockTitle = (day: number, block: ScheduleBlock) => {
    const lines = [
      `${DAYS[day]} · ${block.kind === "break" ? "перерыв" : block.kind === "off" ? "выходной" : "рейд"}${block.range ? ` ${formatScheduleRange(block.range)}` : ""}`,
      ...block.raidIds.map((raidId) => {
        const info = raidInfo(raidId);
        return info ? `${info.board?.name ?? "Доска"} / ${info.raid.name} — ${info.members} перс.` : null;
      }).filter(Boolean),
      block.note
    ];
    return lines.filter(Boolean).join("\n");
  };

  if (!open) return null;

  const axisHours = Array.from({ length: (axis.end - axis.start) / 60 + 1 }, (_, index) => axis.start + index * 60);
  const gridHeight = ((axis.end - axis.start) / 60) * HOUR_PX;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const renderBlock = (day: number, block: ScheduleBlock, lane: number, lanes: number) => {
    const isDragging = drag?.day === day && drag.key === block.key;
    const range = isDragging ? drag.current : block.range!;
    const top = ((range.start - axis.start) / 60) * HOUR_PX;
    const height = Math.max(18, ((range.end - range.start) / 60) * HOUR_PX - 3);
    const isSelected = selected?.day === day && selected.key === block.key;
    const compact = height < 40;
    const style = { top, height, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` };
    const ring = isSelected ? "ring-2 ring-sky-300 ring-offset-1 ring-offset-neutral-900" : "";
    const interactive = editable ? "cursor-grab active:cursor-grabbing" : "cursor-default";

    if (block.kind === "break") {
      return (
        <div
          key={block.key}
          role="button"
          tabIndex={0}
          title={blockTitle(day, block)}
          style={{ ...style, ...HATCH }}
          onPointerDown={(event) => startDrag(event, day, block, "move")}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => { if (event.key === "Enter" && editable) selectBlock(day, block.key); }}
          className={`absolute z-10 flex items-center justify-center gap-1 overflow-hidden rounded-md border border-dashed border-neutral-600 bg-neutral-900/70 px-1 text-[10px] text-gray-400 ${interactive} ${ring}`}
        >
          <Coffee size={11} className="shrink-0" />
          <span className="truncate">Перерыв{compact ? "" : ` · ${formatDuration(range)}`}</span>
        </div>
      );
    }

    const tone = TONES[blockTone(block)];
    const names = block.raidIds.filter((raidId) => raidsById.has(raidId));
    return (
      <div
        key={block.key}
        role="button"
        tabIndex={0}
        title={blockTitle(day, block)}
        style={style}
        onPointerDown={(event) => startDrag(event, day, block, "move")}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => { if (event.key === "Enter" && editable) selectBlock(day, block.key); }}
        className={`group absolute z-10 flex flex-col gap-0.5 overflow-hidden rounded-md border border-l-[3px] px-1.5 py-1 shadow-sm ${tone.block} ${interactive} ${ring} ${isDragging ? "opacity-90 shadow-lg" : ""}`}
      >
        <span className="flex items-baseline gap-1 text-[11px] font-semibold tabular-nums leading-4">
          {formatScheduleRange(range)}
          {compact && names.length > 0 && <span className="truncate font-normal opacity-70">· {names.length > 1 ? `${names.length} рейда` : raidsById.get(names[0])?.name}</span>}
        </span>
        {!compact && singleBoardName(block) && <span className="truncate text-[10px] leading-3 opacity-60">{singleBoardName(block)}</span>}
        {!compact && (names.length > 0
          ? <span className="flex min-h-0 flex-col gap-0.5 overflow-hidden">{names.map((raidId) => raidNameLine(raidId, !singleBoardName(block)))}</span>
          : <span className="text-[10px] leading-4 opacity-60">{editable ? "Рейд не выбран" : "Рейдовое время"}</span>)}
        {!compact && block.note && <span className="truncate text-[10px] italic leading-4 opacity-70">{block.note}</span>}
        {editable && (
          <span
            aria-hidden="true"
            onPointerDown={(event) => startDrag(event, day, block, "resize")}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 transition-opacity group-hover:opacity-100"
          >
            <span className="mx-auto mt-0.5 block h-0.5 w-6 rounded bg-white/50" />
          </span>
        )}
      </div>
    );
  };

  const weekGrid = (
    <div className="min-w-0 max-md:hidden">
      <div className="sticky top-0 z-20 grid border-b border-neutral-800 bg-neutral-900" style={{ gridTemplateColumns: `44px repeat(${DAYS.length}, minmax(0, 1fr))` }}>
        <div />
        {DAYS.map((day, dayIndex) => {
          const isToday = dayIndex === today;
          const isFocus = editable && dayIndex === focusDay && !selected;
          return (
            <button
              key={day}
              type="button"
              onClick={() => { setFocusDay(dayIndex); setSelected(null); setTargetDays([]); }}
              disabled={!editable}
              className={`flex flex-col items-center gap-0.5 rounded-t-md px-1 py-2 text-center disabled:cursor-default ${isFocus ? "bg-sky-500/10" : editable ? "hover:bg-neutral-800/60" : ""}`}
              title={editable ? `Действия с днём: ${day.toLowerCase()}` : undefined}
            >
              <span className={`text-[12px] font-semibold ${isToday ? "text-sky-300" : "text-gray-200"}`}>{day}</span>
              <span className={`text-[10px] ${isToday ? "rounded bg-sky-500/20 px-1.5 text-sky-200" : "text-gray-500"}`}>{isToday ? `сегодня, ${weekDates[dayIndex]}` : weekDates[dayIndex]}</span>
            </button>
          );
        })}
      </div>
      <div className="grid pt-2" style={{ gridTemplateColumns: `44px repeat(${DAYS.length}, minmax(0, 1fr))` }}>
        <div className="relative" style={{ height: gridHeight }}>
          {axisHours.map((minutes) => (
            <span key={minutes} className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-gray-500" style={{ top: ((minutes - axis.start) / 60) * HOUR_PX }}>
              {formatScheduleTime(minutes)}
            </span>
          ))}
        </div>
        {DAYS.map((day, dayIndex) => {
          const blocks = days[dayIndex] ?? [];
          const off = blocks.find((block) => block.kind === "off");
          const untimed = blocks.filter((block) => block.kind !== "off" && !block.range);
          const isToday = dayIndex === today;
          const isFocus = editable && dayIndex === focusDay && !selected;
          return (
            <div
              key={day}
              className={`relative border-l border-neutral-800 ${isToday ? "bg-sky-500/[0.04]" : ""} ${isFocus ? "bg-sky-500/[0.07]" : ""} ${editable && !off ? "cursor-cell" : ""}`}
              style={{ height: gridHeight, backgroundImage: "linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)", backgroundSize: `100% ${HOUR_PX}px` }}
              onMouseMove={(event) => {
                if (!editable || off || drag) return;
                if (event.target !== event.currentTarget) {
                  if (hover) setHover(null);
                  return;
                }
                const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
                const minutes = axis.start + Math.floor((offset / HOUR_PX) * 2) * STEP;
                if (hover?.day !== dayIndex || hover.minutes !== minutes) setHover({ day: dayIndex, minutes });
              }}
              onMouseLeave={() => setHover(null)}
              onClick={(event) => {
                if (!editable || off) return;
                const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
                addBlockAt(dayIndex, axis.start + Math.floor((offset / HOUR_PX) * 2) * STEP);
                setHover(null);
              }}
            >
              {hover?.day === dayIndex && !drag && (
                <div className="pointer-events-none absolute inset-x-1 z-0 rounded border border-dashed border-sky-400/50 px-1 text-[10px] text-sky-300" style={{ top: ((hover.minutes - axis.start) / 60) * HOUR_PX, height: HOUR_PX / 2 }}>
                  + {formatScheduleTime(hover.minutes)}
                </div>
              )}
              {off ? (
                <button
                  type="button"
                  onClick={(event) => { event.stopPropagation(); if (editable) selectBlock(dayIndex, off.key); }}
                  disabled={!editable}
                  style={HATCH}
                  className={`absolute inset-1 flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-neutral-700 text-[11px] text-gray-400 disabled:cursor-default ${selected?.day === dayIndex && selected.key === off.key ? "ring-2 ring-sky-300" : ""}`}
                >
                  <Moon size={14} />
                  Выходной
                  {off.note && <span className="px-2 text-center text-[10px] italic text-gray-500">{off.note}</span>}
                </button>
              ) : (
                <>
                  {layoutScheduleDay(blocks).map(({ block, lane, lanes }) => renderBlock(dayIndex, block, lane, lanes))}
                  {untimed.map((block, index) => (
                    <button
                      key={block.key}
                      type="button"
                      onClick={(event) => { event.stopPropagation(); if (editable) selectBlock(dayIndex, block.key); }}
                      className="absolute inset-x-1 z-10 rounded border border-dashed border-neutral-600 bg-neutral-900 px-1 text-[10px] text-gray-400"
                      style={{ top: 2 + index * 20 }}
                    >
                      {block.kind === "break" ? "Перерыв (без времени)" : block.note || "Без времени"}
                    </button>
                  ))}
                </>
              )}
              {isToday && nowMinutes >= axis.start && nowMinutes <= axis.end && (
                <div className="pointer-events-none absolute inset-x-0 z-30 border-t-2 border-rose-400" style={{ top: ((nowMinutes - axis.start) / 60) * HOUR_PX }}>
                  <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-rose-400" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const agenda = (
    <div className="space-y-2 md:hidden">
      {DAYS.map((day, dayIndex) => {
        const blocks = days[dayIndex] ?? [];
        const isToday = dayIndex === today;
        return (
          <section key={day} className={`rounded-md border ${isToday ? "border-sky-500/50 bg-sky-500/[0.05]" : "border-neutral-800 bg-neutral-950/40"}`}>
            <header className="flex items-center justify-between px-3 py-2">
              <span className="text-sm font-semibold text-gray-100">{day} <span className="ml-1 text-[11px] font-normal text-gray-500">{weekDates[dayIndex]}{isToday ? " · сегодня" : ""}</span></span>
              {editable && <button type="button" onClick={() => addDefaultBlock(dayIndex)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-sky-300 hover:bg-sky-500/10"><Plus size={12} /> Событие</button>}
            </header>
            {blocks.length === 0 ? (
              <p className="px-3 pb-3 text-[12px] text-gray-500">Свободно</p>
            ) : (
              <ul className="space-y-1 px-2 pb-2">
                {blocks.map((block) => {
                  const tone = block.kind === "raid" ? TONES[blockTone(block)] : null;
                  const isSelected = selected?.day === dayIndex && selected.key === block.key;
                  return (
                    <li key={block.key}>
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => selectBlock(dayIndex, block.key)}
                        style={tone ? undefined : HATCH}
                        className={`flex w-full flex-col gap-0.5 rounded-md border px-2.5 py-2 text-left disabled:cursor-default ${tone ? `border-l-[3px] ${tone.block}` : "border-dashed border-neutral-700 text-gray-400"} ${isSelected ? "ring-2 ring-sky-300" : ""}`}
                      >
                        <span className="text-[12px] font-semibold tabular-nums">
                          {block.kind === "off" ? "Выходной" : block.kind === "break" ? `Перерыв${block.range ? ` · ${formatScheduleRange(block.range)}` : ""}` : block.range ? formatScheduleRange(block.range) : "Без времени"}
                        </span>
                        {block.raidIds.map((raidId) => raidNameLine(raidId))}
                        {block.note && <span className="text-[11px] italic opacity-70">{block.note}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );

  const dayChips = (exclude: number) => (
    <div className="flex flex-wrap gap-1">
      {DAYS.map((day, dayIndex) => dayIndex === exclude ? null : (
        <button
          key={day}
          type="button"
          aria-pressed={targetDays.includes(dayIndex)}
          onClick={() => setTargetDays((previous) => previous.includes(dayIndex) ? previous.filter((item) => item !== dayIndex) : [...previous, dayIndex])}
          className={`h-7 min-w-9 rounded-md border px-2 text-[11px] ${targetDays.includes(dayIndex) ? "border-sky-500 bg-sky-500/20 text-sky-100" : "border-neutral-700 text-gray-400 hover:bg-neutral-800"}`}
        >
          {SHORT_DAYS[dayIndex]}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setTargetDays((previous) => previous.length === DAYS.length - 1 ? [] : DAYS.map((_, index) => index).filter((index) => index !== exclude))}
        className="h-7 rounded-md px-2 text-[11px] text-sky-300 hover:bg-sky-500/10"
      >
        {targetDays.length === DAYS.length - 1 ? "Снять" : "Все"}
      </button>
    </div>
  );

  const startOptions = Array.from({ length: DAY_MINUTES / STEP }, (_, index) => index * STEP);

  const editorPanel = !editable ? null : (
    <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-l border-neutral-800 bg-neutral-950/40 p-4 scrollbar-thin max-md:border-l-0 max-md:border-t">
      {selectedBlock && selected ? (
        <>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] text-gray-500">{DAYS[selected.day]}, {weekDates[selected.day]}</p>
              <h3 className="text-sm font-semibold text-gray-100">
                {selectedBlock.kind === "off" ? "Выходной" : selectedBlock.kind === "break" ? "Перерыв" : "Рейд"}
                {selectedBlock.range ? ` · ${formatScheduleRange(selectedBlock.range)}` : ""}
              </h3>
            </div>
            <button type="button" onClick={() => setSelected(null)} className="rounded p-1 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title="Готово (Esc)"><X size={14} /></button>
          </div>

          {selectedBlock.kind !== "off" && (
            <div className="grid grid-cols-2 rounded-md border border-neutral-700 p-0.5" role="radiogroup" aria-label="Тип события">
              {(["raid", "break"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={selectedBlock.kind === kind}
                  onClick={() => updateBlock(selected.day, selected.key, kind === "raid"
                    ? { kind: "raid", inferred: false }
                    : { kind: "break", raidIds: [], inferred: false })}
                  className={`h-7 rounded text-[12px] ${selectedBlock.kind === kind ? "bg-neutral-700 text-gray-100" : "text-gray-400 hover:text-gray-200"}`}
                >
                  {kind === "raid" ? "Рейд" : "Перерыв"}
                </button>
              ))}
            </div>
          )}

          {selectedBlock.kind !== "off" && (
            <div className="space-y-2">
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1 space-y-1 text-[11px] text-gray-500">
                  Начало
                  <select
                    value={selectedBlock.range?.start ?? 19 * 60}
                    onChange={(event) => {
                      const start = Number(event.target.value);
                      const duration = selectedBlock.range ? selectedBlock.range.end - selectedBlock.range.start : DEFAULT_RAID_MINUTES;
                      updateBlock(selected.day, selected.key, { range: clampRange({ start, end: start + duration }), inferred: false });
                    }}
                    className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-[12px] tabular-nums text-gray-100 outline-none focus:border-sky-500"
                  >
                    {startOptions.map((minutes) => <option key={minutes} value={minutes}>{formatScheduleTime(minutes)}</option>)}
                  </select>
                </label>
                <span className="pb-2 text-gray-600">—</span>
                <label className="min-w-0 flex-1 space-y-1 text-[11px] text-gray-500">
                  Конец
                  <select
                    value={selectedBlock.range?.end ?? 22 * 60}
                    onChange={(event) => {
                      const start = selectedBlock.range?.start ?? 19 * 60;
                      updateBlock(selected.day, selected.key, { range: clampRange({ start, end: Number(event.target.value) }), inferred: false });
                    }}
                    className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-[12px] tabular-nums text-gray-100 outline-none focus:border-sky-500"
                  >
                    {endOptions(selectedBlock.range).map((minutes) => <option key={minutes} value={minutes}>{minutesLabel(minutes)}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-[11px] text-gray-500">
                {selectedBlock.range ? `Длительность ${formatDuration(selectedBlock.range)}` : "Время не задано"}
                {selectedBlock.inferred ? " · время взято из соседних событий" : ""}
              </p>
              {selectedBlock.kind === "raid" && presets.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {presets.map((range) => {
                    const active = selectedBlock.range?.start === range.start && selectedBlock.range?.end === range.end;
                    return (
                      <button
                        key={formatScheduleRange(range)}
                        type="button"
                        onClick={() => updateBlock(selected.day, selected.key, { range })}
                        className={`rounded-md border px-2 py-1 text-[11px] tabular-nums ${active ? "border-sky-500 bg-sky-500/15 text-sky-100" : "border-neutral-700 text-gray-400 hover:bg-neutral-800"}`}
                      >
                        {formatScheduleRange(range)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {selectedBlock.kind === "raid" && (
            <div className="space-y-2">
              <div>
                <h4 className="text-[12px] font-medium text-gray-200">Рейды</h4>
                <p className="text-[11px] text-gray-500">Можно отметить несколько — они идут в это время параллельно.</p>
              </div>
              {boards.map((board) => {
                const boardRaids = raids.filter((raid) => raid.tier === board.id);
                if (boardRaids.length === 0) return null;
                const tone = TONES[boardTone(board)];
                return (
                  <div key={board.id} className="space-y-1">
                    <p className="flex items-center gap-1.5 text-[11px] text-gray-400">
                      <span className={`h-2 w-2 rounded-full ${tone.dot}`} />
                      <span className="truncate">{board.game === "forever" ? `WoW Forever · ${board.name}` : board.name}</span>
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {boardRaids.map((raid) => {
                        const checked = selectedBlock.raidIds.includes(raid.id);
                        const members = [...raid.tanks, ...raid.damagers, ...raid.healers].filter(Boolean).length;
                        return (
                          <button
                            key={raid.id}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => updateBlock(selected.day, selected.key, {
                              raidIds: checked ? selectedBlock.raidIds.filter((id) => id !== raid.id) : [...selectedBlock.raidIds, raid.id]
                            })}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${checked ? `${tone.block} border-l` : "border-neutral-700 text-gray-300 hover:bg-neutral-800"}`}
                          >
                            {raid.name}
                            <span className="tabular-nums opacity-60">{members}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <label className="space-y-1 text-[11px] text-gray-500">
            Комментарий
            <input
              value={selectedBlock.note}
              onChange={(event) => updateBlock(selected.day, selected.key, { note: event.target.value.slice(0, 160) })}
              maxLength={160}
              placeholder="Цель, сбор, примечание"
              className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-[12px] text-gray-100 outline-none placeholder:text-gray-600 focus:border-sky-500"
            />
          </label>

          {selectedBlock.kind !== "off" && (
            <div className="space-y-2 rounded-md border border-neutral-800 p-3">
              <p className="text-[12px] font-medium text-gray-200">Повторить в другие дни</p>
              {dayChips(selected.day)}
              <button
                type="button"
                disabled={targetDays.length === 0}
                onClick={() => repeatBlock(selected.day, selectedBlock, targetDays)}
                className="inline-flex items-center gap-1.5 rounded-md border border-neutral-700 px-2.5 py-1.5 text-[11px] text-gray-200 hover:bg-neutral-800 disabled:opacity-40"
              >
                <Copy size={12} /> {targetDays.length > 0 ? `Добавить в ${dayCountLabel(targetDays.length)}` : "Выберите дни"}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => removeBlock(selected.day, selected.key)}
            className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-red-900/60 px-3 py-1.5 text-[12px] text-red-300 hover:bg-red-950/40"
          >
            <Trash2 size={13} /> Удалить {selectedBlock.kind === "off" ? "выходной" : "событие"}
          </button>
        </>
      ) : (
        <>
          <div>
            <p className="text-[11px] text-gray-500">{weekDates[focusDay]}</p>
            <h3 className="text-sm font-semibold text-gray-100">{DAYS[focusDay]}</h3>
          </div>
          <p className="text-[12px] leading-5 text-gray-400">
            Нажмите на пустое место в дне — появится рейд на 3 часа с этого времени. Событие можно перетащить, а нижний край — потянуть. Нажмите на событие, чтобы выбрать рейды.
          </p>
          <button type="button" onClick={() => addDefaultBlock(focusDay)} className="inline-flex items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-[12px] font-medium text-white hover:bg-sky-500">
            <Plus size={14} /> Событие в {DAYS[focusDay].toLowerCase()}
          </button>
          <div className="space-y-2 rounded-md border border-neutral-800 p-3">
            <p className="text-[12px] font-medium text-gray-200">Скопировать {DAYS[focusDay].toLowerCase()} в</p>
            {dayChips(focusDay)}
            <p className="text-[11px] text-gray-500">События в выбранных днях будут заменены.</p>
            <button
              type="button"
              disabled={targetDays.length === 0}
              onClick={() => copyDay(focusDay, targetDays)}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-700 px-2.5 py-1.5 text-[11px] text-gray-200 hover:bg-neutral-800 disabled:opacity-40"
            >
              <Copy size={12} /> {targetDays.length > 0 ? `Скопировать в ${dayCountLabel(targetDays.length)}` : "Выберите дни"}
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setDayOff(focusDay)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-700 px-2.5 py-1.5 text-[11px] text-gray-300 hover:bg-neutral-800"><Moon size={12} /> Выходной</button>
            <button type="button" onClick={() => clearDay(focusDay)} disabled={(days[focusDay] ?? []).length === 0} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-700 px-2.5 py-1.5 text-[11px] text-gray-300 hover:bg-neutral-800 disabled:opacity-40"><Trash2 size={12} /> Очистить день</button>
          </div>
        </>
      )}
    </aside>
  );

  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/70 p-4 max-md:p-0" onClick={requestClose}>
      <div className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl max-md:h-full max-md:max-h-none max-md:rounded-none" role="dialog" aria-modal="true" aria-label="Расписание рейдов" onClick={(event) => event.stopPropagation()}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-sky-500/10 p-2 text-sky-300"><CalendarDays size={17} /></span>
            <div>
              <h2 className="text-sm font-semibold text-gray-100">Расписание рейдов</h2>
              <p className="mt-0.5 text-[11px] text-gray-500">Рейдовая неделя {weekDates[0]} — {weekDates[DAYS.length - 1]} · со среды по вторник</p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {usedTones.map((tone) => (
              <span key={tone} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400">
                <span className={`h-2 w-2 rounded-full ${TONES[tone].dot}`} />{TONES[tone].label}
              </span>
            ))}
            <button type="button" onClick={requestClose} className="ui-modal-close"><X size={17} /><span className="sr-only">Закрыть</span></button>
          </div>
        </div>

        <div className={`grid min-h-0 flex-1 ${editable ? "md:grid-cols-[minmax(0,1fr)_300px]" : ""} max-md:overflow-y-auto`}>
          <div className="min-h-0 overflow-y-auto px-3 pb-4 scrollbar-thin max-md:overflow-visible max-md:pt-3">
            {loading ? (
              <div className="py-16 text-center text-sm text-gray-500">Загрузка расписания...</div>
            ) : (
              <>
                {weekGrid}
                {agenda}
              </>
            )}
          </div>
          {editorPanel}
        </div>

        {saveError && <div className="border-t border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200">{saveError}</div>}
        <div className="flex items-center justify-between gap-3 border-t border-neutral-800 px-4 py-3">
          <span className="text-[11px] text-gray-500">{dirty && editable ? "Есть несохранённые изменения" : editable ? "Изменения видны всем после сохранения" : "Расписание составляет админ"}</span>
          <div className="flex gap-2">
            <button type="button" onClick={requestClose} className="rounded-md border border-neutral-700 px-3 py-2 text-xs text-gray-300 hover:bg-neutral-800">{editable ? "Отмена" : "Закрыть"}</button>
            {editable && <button type="button" onClick={handleSave} disabled={saving || loading || !dirty} className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40"><Save size={14} /> {saving ? "Сохранение..." : "Сохранить"}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
