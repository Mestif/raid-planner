const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTypeScriptModule(filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename
  }).outputText;
  const loaded = { exports: {} };
  new Function("exports", "require", "module", output)(loaded.exports, require, loaded);
  return loaded.exports;
}

const schedule = loadTypeScriptModule(path.join(__dirname, "..", "src", "utils", "schedule.ts"));

const cell = (time, raidId = "", note = "") => ({ time, raidId, note });

test("time ranges parse, format and handle overnight", () => {
  assert.deepEqual(schedule.parseScheduleRange("13.00-18.00"), { start: 780, end: 1080 });
  assert.deepEqual(schedule.parseScheduleRange("9:30 - 12.00"), { start: 570, end: 720 });
  assert.deepEqual(schedule.parseScheduleRange("19.00-24.00"), { start: 1140, end: 1440 });
  assert.deepEqual(schedule.parseScheduleRange("22.00-01.00"), { start: 1320, end: 1500 });
  assert.equal(schedule.formatScheduleRange({ start: 1320, end: 1500 }), "22.00-01.00");
  assert.equal(schedule.parseScheduleRange("18.00-18.00"), null);
  assert.equal(schedule.parseScheduleRange("вечер"), null);
  assert.equal(schedule.formatDuration({ start: 780, end: 1080 }), "5 ч");
  assert.equal(schedule.formatDuration({ start: 780, end: 870 }), "1 ч 30 мин");
});

test("current stored day keeps its meaning: legacy break sits in the gap and is saved untouched", () => {
  const day = [cell("13.00-18.00"), cell("перерыв"), cell("19.00-24.00")];
  const blocks = schedule.groupScheduleDay(day);
  assert.deepEqual(blocks.map((block) => [block.kind, block.range, block.inferred]), [
    ["raid", { start: 780, end: 1080 }, false],
    ["break", { start: 1080, end: 1140 }, true],
    ["raid", { start: 1140, end: 1440 }, false]
  ]);
  assert.deepEqual(schedule.blocksToScheduleCells(blocks), day);
});

test("parallel raids at the same time become one block and split back into cells", () => {
  const day = [
    cell("19.00-24.00", "raid-2"),
    cell("13.00-18.00", "raid-1"),
    cell("19.00-24.00", "raid-3"),
    cell("19.00-24.00", "raid-3")
  ];
  const blocks = schedule.groupScheduleDay(day);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[1].raidIds, ["raid-2", "raid-3"]);
  assert.deepEqual(schedule.blocksToScheduleCells(blocks), [
    cell("13.00-18.00", "raid-1"),
    cell("19.00-24.00", "raid-2"),
    cell("19.00-24.00", "raid-3")
  ]);
  assert.equal(
    schedule.describeScheduleBlock(blocks[1], (id) => ({ "raid-2": "Raid 2", "raid-3": "Raid 3" })[id] ?? null),
    "19.00-24.00 (Raid 2, Raid 3)"
  );
});

test("different notes stay separate blocks so nothing is lost on save", () => {
  const day = [cell("19.00-24.00", "a", "прогресс"), cell("19.00-24.00", "b", "фарм")];
  const blocks = schedule.groupScheduleDay(day);
  assert.equal(blocks.length, 2);
  assert.deepEqual(schedule.blocksToScheduleCells(blocks), day);
});

test("editing a block into an existing one merges raids; timed breaks are stored with time", () => {
  const day = schedule.groupScheduleDay([cell("19.00-24.00", "a"), cell("20.00-23.00", "b")]);
  const moved = { ...day[1], range: { start: 1140, end: 1440 } };
  const { day: next, key } = schedule.replaceBlockInDay(day, day[1].key, moved);
  assert.equal(next.length, 1);
  assert.deepEqual(next[0].raidIds, ["a", "b"]);
  assert.equal(next[0].key, key);

  const breakBlock = schedule.withBlockKey({ key: "", kind: "break", range: { start: 1080, end: 1140 }, inferred: false, raidIds: [], note: "" });
  assert.deepEqual(schedule.blocksToScheduleCells([breakBlock]), [cell("перерыв 18.00-19.00")]);
  assert.deepEqual(schedule.groupScheduleDay([cell("перерыв 18.00-19.00")])[0].range, { start: 1080, end: 1140 });
  assert.equal(schedule.describeScheduleBlock(breakBlock, () => null), "перерыв");
});

test("overlapping blocks get side-by-side lanes and the axis covers all events", () => {
  const blocks = schedule.groupScheduleDay([cell("13.00-18.00", "a"), cell("16.00-20.00", "b"), cell("21.00-23.00", "c")]);
  const laid = schedule.layoutScheduleDay(blocks).map((item) => [item.block.raidIds[0], item.lane, item.lanes]);
  assert.deepEqual(laid, [["a", 0, 2], ["b", 1, 2], ["c", 0, 1]]);
  assert.deepEqual(schedule.scheduleAxis([blocks, []]), { start: 780, end: 1380 });
  assert.deepEqual(schedule.scheduleAxis([[], []]), { start: 1080, end: 1440 });
  assert.deepEqual(schedule.scheduleAxis([schedule.groupScheduleDay([cell("20.00-21.00")])]), { start: 900, end: 1260 });
});

test("popular ranges come from raid blocks only", () => {
  const week = [
    schedule.groupScheduleDay([cell("13.00-18.00"), cell("перерыв"), cell("19.00-24.00")]),
    schedule.groupScheduleDay([cell("13.00-18.00"), cell("19.00-24.00", "x")]),
    schedule.groupScheduleDay([cell("20.00-23.00")])
  ];
  assert.deepEqual(schedule.popularScheduleRanges(week, 2).map(schedule.formatScheduleRange), ["13.00-18.00", "19.00-24.00"]);
});
