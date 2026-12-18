/**
 * Weekly schedule model on top of the stored `cells[day][]` format.
 *
 * Storage stays backward compatible: one cell per (time, raid). The editor and
 * the week grid work with blocks: cells of one day with the same kind, time and
 * note are merged, so parallel raids at 19.00-24.00 become one block with
 * several raids.
 */

export interface ScheduleCellLike {
  time: string;
  raidId: string;
  note: string;
}

export type ScheduleBlockKind = "raid" | "break" | "off";

/** Minutes from 00.00 of the day; `end` is past 1440 for overnight events. */
export interface ScheduleRange {
  start: number;
  end: number;
}

export interface ScheduleBlock {
  key: string;
  kind: ScheduleBlockKind;
  range: ScheduleRange | null;
  /** Legacy "перерыв" without time: range inferred from the neighbours, saved untouched. */
  inferred: boolean;
  raidIds: string[];
  note: string;
}

export const SCHEDULE_BREAK_WORD = "перерыв";
export const SCHEDULE_OFF_WORD = "выходной";
export const SCHEDULE_MAX_CELLS_PER_DAY = 16;
export const DAY_MINUTES = 24 * 60;
export const DEFAULT_RAID_MINUTES = 3 * 60;

const TIME_RE = /^(\d{1,2})[.:](\d{2})$/;

export function parseScheduleTime(value: string): number | null {
  const match = TIME_RE.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
  return hours * 60 + minutes;
}

/** 780 → "13.00"; 1440 → "24.00"; overnight 1500 → "01.00". */
export function formatScheduleTime(minutes: number): string {
  const value = minutes > DAY_MINUTES ? minutes - DAY_MINUTES : minutes;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}.${String(value % 60).padStart(2, "0")}`;
}

export function parseScheduleRange(value: string): ScheduleRange | null {
  const parts = value.trim().split(/\s*[-–—]\s*/);
  if (parts.length !== 2) return null;
  const start = parseScheduleTime(parts[0]);
  const end = parseScheduleTime(parts[1]);
  if (start === null || end === null || start >= DAY_MINUTES) return null;
  if (end === start) return null;
  return { start, end: end > start ? end : end + DAY_MINUTES };
}

export function formatScheduleRange(range: ScheduleRange): string {
  return `${formatScheduleTime(range.start)}-${formatScheduleTime(range.end)}`;
}

export function scheduleCellKind(cell: ScheduleCellLike): ScheduleBlockKind {
  const time = cell.time.trim().toLowerCase();
  if (time.startsWith(SCHEDULE_BREAK_WORD)) return "break";
  if (time === SCHEDULE_OFF_WORD) return "off";
  return "raid";
}

function cellRange(cell: ScheduleCellLike, kind: ScheduleBlockKind): ScheduleRange | null {
  if (kind === "off") return null;
  const text = kind === "break" ? cell.time.trim().slice(SCHEDULE_BREAK_WORD.length) : cell.time;
  return parseScheduleRange(text);
}

export function isScheduleCellBlank(cell: ScheduleCellLike): boolean {
  return !cell.time.trim() && !cell.raidId.trim() && !cell.note.trim();
}

function blockKey(kind: ScheduleBlockKind, range: ScheduleRange | null, rawTime: string, note: string): string {
  const time = range ? formatScheduleRange(range) : rawTime.trim().toLowerCase();
  return `${kind}|${time}|${note.trim()}`;
}

function compareBlocks(a: ScheduleBlock, b: ScheduleBlock): number {
  if (a.kind === "off" || b.kind === "off") return Number(b.kind === "off") - Number(a.kind === "off");
  const aStart = a.range?.start ?? Number.POSITIVE_INFINITY;
  const bStart = b.range?.start ?? Number.POSITIVE_INFINITY;
  if (aStart !== bStart) return aStart - bStart;
  return (a.range?.end ?? 0) - (b.range?.end ?? 0);
}

/** Groups one day's cells into blocks sorted by time. */
export function groupScheduleDay(cells: ScheduleCellLike[]): ScheduleBlock[] {
  const rows = cells.filter((cell) => !isScheduleCellBlank(cell));
  const kinds = rows.map(scheduleCellKind);
  const ranges = rows.map((cell, index) => cellRange(cell, kinds[index]));

  // A legacy "перерыв" without time sits between two raid slots: show it in that gap.
  const inferred = rows.map((_, index) => {
    if (kinds[index] !== "break" || ranges[index]) return null;
    const previous = ranges.slice(0, index).reverse().find((range, offset) => range && kinds[index - 1 - offset] === "raid");
    const next = ranges.slice(index + 1).find((range, offset) => range && kinds[index + 1 + offset] === "raid");
    if (previous && next && previous.end < next.start) return { start: previous.end, end: next.start };
    return null;
  });

  const blocks = new Map<string, ScheduleBlock>();
  rows.forEach((cell, index) => {
    const kind = kinds[index];
    const range = ranges[index];
    const key = blockKey(kind, range, cell.time, cell.note);
    let block = blocks.get(key);
    if (!block) {
      block = {
        key,
        kind,
        range: range ?? inferred[index],
        inferred: !range && Boolean(inferred[index]),
        raidIds: [],
        note: cell.note.trim()
      };
      blocks.set(key, block);
    }
    const raidId = cell.raidId.trim();
    if (kind === "raid" && raidId && !block.raidIds.includes(raidId)) block.raidIds.push(raidId);
  });
  return [...blocks.values()].sort(compareBlocks);
}

function blockTime(block: ScheduleBlock): string {
  if (block.kind === "off") return SCHEDULE_OFF_WORD;
  if (block.kind === "break") {
    return block.range && !block.inferred ? `${SCHEDULE_BREAK_WORD} ${formatScheduleRange(block.range)}` : SCHEDULE_BREAK_WORD;
  }
  return block.range ? formatScheduleRange(block.range) : "";
}

/** Blocks back to stored cells: one cell per raid, ordered by time. */
export function blocksToScheduleCells(blocks: ScheduleBlock[]): ScheduleCellLike[] {
  return [...blocks].sort(compareBlocks).flatMap((block) => {
    const time = blockTime(block);
    const note = block.note.trim();
    if (block.kind === "raid" && block.raidIds.length > 0) {
      return block.raidIds.map((raidId) => ({ time, raidId, note }));
    }
    return [{ time, raidId: "", note }];
  }).filter((cell) => !isScheduleCellBlank(cell));
}

/** Re-keys a block after its time, kind or note changed. */
export function withBlockKey(block: ScheduleBlock): ScheduleBlock {
  return { ...block, key: blockKey(block.kind, block.range, blockTime(block), block.note) };
}

/**
 * Adds `block` to a day: a block with the same key gets the raids merged,
 * otherwise the block is appended. Returns the new day.
 */
export function mergeBlockIntoDay(day: ScheduleBlock[], block: ScheduleBlock): ScheduleBlock[] {
  const keyed = withBlockKey(block);
  const existing = day.find((item) => item.key === keyed.key);
  if (!existing) return [...day, keyed].sort(compareBlocks);
  return day.map((item) => item.key === keyed.key
    ? { ...item, raidIds: [...new Set([...item.raidIds, ...keyed.raidIds])] }
    : item);
}

/** Replaces a block by key, merging with an identical block if the edit made them equal. */
export function replaceBlockInDay(day: ScheduleBlock[], key: string, next: ScheduleBlock): { day: ScheduleBlock[]; key: string } {
  const keyed = withBlockKey(next);
  const rest = day.filter((item) => item.key !== key);
  const merged = mergeBlockIntoDay(rest, keyed);
  return { day: merged, key: keyed.key };
}

export interface PositionedBlock {
  block: ScheduleBlock;
  lane: number;
  lanes: number;
}

/** Side-by-side lanes for overlapping timed blocks of one day. */
export function layoutScheduleDay(blocks: ScheduleBlock[]): PositionedBlock[] {
  const timed = blocks.filter((block) => block.range).sort(compareBlocks);
  const result: PositionedBlock[] = [];
  let cluster: PositionedBlock[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const flush = () => {
    const lanes = Math.max(1, laneEnds.length);
    for (const item of cluster) item.lanes = lanes;
    result.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const block of timed) {
    const range = block.range!;
    if (cluster.length > 0 && range.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= range.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(range.end);
    } else {
      laneEnds[lane] = range.end;
    }
    cluster.push({ block, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, range.end);
  }
  if (cluster.length > 0) flush();
  return result;
}

/** Visible hours of the week grid: whole hours around every timed block. */
export function scheduleAxis(days: ScheduleBlock[][]): { start: number; end: number } {
  const ranges = days.flat().map((block) => block.range).filter((range): range is ScheduleRange => Boolean(range));
  if (ranges.length === 0) return { start: 18 * 60, end: DAY_MINUTES };
  let start = Math.floor(Math.min(...ranges.map((range) => range.start)) / 60) * 60;
  let end = Math.ceil(Math.max(...ranges.map((range) => range.end)) / 60) * 60;
  if (end - start < 6 * 60) {
    start = Math.max(0, end - 6 * 60);
    if (end - start < 6 * 60) end = start + 6 * 60;
  }
  return { start, end };
}

export function formatDuration(range: ScheduleRange): string {
  const minutes = range.end - range.start;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} мин`;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

/** Most used raid time ranges of the week, for one-click presets. */
export function popularScheduleRanges(days: ScheduleBlock[][], limit = 4): ScheduleRange[] {
  const counts = new Map<string, { range: ScheduleRange; count: number }>();
  for (const block of days.flat()) {
    if (block.kind !== "raid" || !block.range) continue;
    const key = formatScheduleRange(block.range);
    const entry = counts.get(key) ?? { range: block.range, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.range.start - b.range.start)
    .slice(0, limit)
    .map((entry) => entry.range)
    .sort((a, b) => a.start - b.start);
}

/** Short text of a block for the header and lists: "19.00-24.00 (Raid 1, Raid 2)". */
export function describeScheduleBlock(block: ScheduleBlock, raidName: (raidId: string) => string | null): string {
  if (block.kind === "off") return block.note ? `выходной · ${block.note}` : "выходной";
  // The neighbours already show when a break starts and ends.
  const time = block.kind === "break" ? "перерыв" : block.range ? formatScheduleRange(block.range) : "";
  const names = block.raidIds.map(raidName).filter((name): name is string => Boolean(name));
  return [
    names.length > 0 ? `${time} (${names.join(", ")})` : time,
    block.note
  ].filter(Boolean).join(" · ");
}

export function countScheduleCells(day: ScheduleBlock[]): number {
  return blocksToScheduleCells(day).length;
}
