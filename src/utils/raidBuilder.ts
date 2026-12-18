/**
 * "Собрать рейды с нуля": a mixed-integer model that re-assigns every account's
 * characters across the board's raids at once, instead of the local search's
 * account-row moves.
 *
 * Heroic/Normal split boards are about gearing: the objective is the expected
 * loot value per wave (P1 first), with raid viability as hard-ish constraints.
 * Mythic progression boards are about killing bosses: composition, buffs and
 * utility dominate and loot only breaks ties (unless loot targets are set).
 */
import type { Player, Raid, RaidLayoutState } from "../store/useRaidStore";
import type { TierPriority } from "./classColors";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import { RAID_SLOTS } from "../../shared/domain";
import {
  getItemNeedMatrix,
  hasExplicitLootTargets,
  lootPriorityOf,
  optimizationModeFor,
  type OptimizationContext,
  type OptimizationMode
} from "./itemLootOptimizer";
import {
  ESSENTIAL_RAID_EFFECTS,
  HEROIC_SPLIT_CORE_EFFECTS,
  getRaidEffectsForClass,
  isHealerClass,
  isTankClass,
  type RaidEffect
} from "./splitOptimizer";

export type RaidRoleKey = "tanks" | "healers" | "damagers";
const ROLES: RaidRoleKey[] = ["tanks", "healers", "damagers"];

export interface RaidBuildOptions {
  lootPriorityLimit: TierPriority;
  catalog?: SeasonLootCatalog;
  /** Also consider characters of the same accounts that are not on this board yet. */
  includeBench?: boolean;
  /** Candidate recipients kept per item (largest expected value first). */
  recipientsPerItem?: number;
  /** Bonus per character kept in its current raid and role (fewer moves on ties). */
  stabilityWeight?: number;
  now?: number;
  region?: string;
}

export interface RaidBuildModel {
  lp: string;
  mode: OptimizationMode;
  variableCount: number;
  constraintCount: number;
  decode: (columns: Record<string, { Primal: number }>) => Raid[];
}

export interface HighsLike {
  solve: (problem: string, options?: Record<string, unknown>) => {
    Status: string;
    ObjectiveValue: number;
    Columns: Record<string, { Primal: number }>;
  };
}

export interface RaidBuildResult {
  raids: Raid[];
  status: string;
  objective: number;
  mode: OptimizationMode;
}

interface Candidate {
  player: Player;
  index: number;
  roles: RaidRoleKey[];
}

function playerIds(raid: Raid): string[] {
  return [...raid.tanks, ...raid.healers, ...raid.damagers].filter(Boolean);
}

function currentRole(raids: Raid[], playerId: string): RaidRoleKey | null {
  for (const raid of raids) {
    for (const role of ROLES) if (raid[role].includes(playerId)) return role;
  }
  return null;
}

const TANK_SPECIALIZATIONS = new Set(["Protection", "Guardian", "Blood", "Brewmaster", "Vengeance"]);
const HEALER_SPECIALIZATIONS = new Set(["Holy", "Discipline", "Restoration", "Preservation", "Mistweaver"]);

/**
 * Roles a character may take. Characters already on the board keep their role
 * and loot profile. New characters (empty board, bench) also take the role of
 * their active Armory spec and any role they hold on other boards, because the
 * loot profile alone marks few tanks and healers.
 */
function rolesFor(player: Player, placedRole: RaidRoleKey | null, extraRoles: Iterable<RaidRoleKey> = []): RaidRoleKey[] {
  const roles = new Set<RaidRoleKey>(extraRoles);
  if (placedRole) roles.add(placedRole);
  if (player.lootProfile === "tank") roles.add("tanks");
  else if (player.lootProfile === "healer") roles.add("healers");
  else if (player.lootProfile && player.lootProfile !== "unassigned") roles.add("damagers");
  if (roles.size === 0) roles.add("damagers");
  return [...roles].filter((role) =>
    role === "damagers"
    || (role === "tanks" && isTankClass(player.class))
    || (role === "healers" && isHealerClass(player.class))
  );
}

/** Weight of one expected item for a loot wave. Active waves dominate, later waves are residual. */
function waveWeight(priority: TierPriority | null, limit: TierPriority): number {
  if (priority == null) return 0.02;
  if (priority <= limit) return 100;
  return 100 * Math.pow(0.08, priority - limit);
}

const UTILITY_EFFECTS: RaidEffect[] = ["Bloodlust", "Combat Resurrection"];

/** Normal/Heroic flex raids hold up to 30 players, Mythic exactly 20. */
const FLEX_RAID_SIZE = 30;
const MYTHIC_RAID_SIZE = 20;
const MYTHIC_ITEM_LEVEL_WEIGHT = 100;

/** Characters already placed on another raid board with the same difficulty (same weekly lockout). */
function sameDifficultyPlayerIds(layout: RaidLayoutState, boardId: string, mode: OptimizationMode): Set<string> {
  const boardIds = new Set(layout.boards
    .filter((board) => board.id !== boardId && board.kind !== "party")
    .filter((board) => optimizationModeFor({ mode: board.optimizationMode, boardName: board.name, saveFilters: board.saveFilters ?? [] }) === mode)
    .map((board) => board.id));
  return new Set(layout.raids.filter((raid) => boardIds.has(raid.tier)).flatMap(playerIds));
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 10_000) / 10_000;
  return rounded === 0 ? "0" : String(rounded);
}

class LpWriter {
  objective: string[] = [];
  constraints: string[] = [];
  bounds: string[] = [];
  binaries: string[] = [];
  private counter = 0;

  term(coefficient: number, variable: string): string {
    if (coefficient === 0) return "";
    const sign = coefficient < 0 ? "-" : "+";
    return ` ${sign} ${fmt(Math.abs(coefficient))} ${variable}`;
  }

  addObjective(coefficient: number, variable: string) {
    if (Math.abs(coefficient) < 1e-6) return;
    this.objective.push(this.term(coefficient, variable));
  }

  addConstraint(terms: Array<[number, string]>, sense: "<=" | ">=" | "=", rhs: number) {
    const body = terms.filter(([coefficient]) => coefficient !== 0).map(([coefficient, variable]) => this.term(coefficient, variable)).join("");
    if (!body) return;
    this.counter += 1;
    this.constraints.push(` c${this.counter}:${body} ${sense} ${fmt(rhs)}`);
  }

  get constraintCount(): number {
    return this.counter;
  }

  toString(): string {
    const chunk = (parts: string[]) => {
      const lines: string[] = [];
      for (let index = 0; index < parts.length; index += 40) lines.push(parts.slice(index, index + 40).join(""));
      return lines.join("\n");
    };
    return [
      "Maximize",
      ` obj:${this.objective.length > 0 ? `\n${chunk(this.objective)}` : " 0 x_dummy"}`,
      "Subject To",
      ...this.constraints,
      "Bounds",
      ...this.bounds,
      "Binary",
      ...this.binaries.map((name) => ` ${name}`),
      "End",
      ""
    ].join("\n");
  }
}

export function buildRaidAssemblyModel(
  layout: RaidLayoutState,
  boardId: string,
  options: RaidBuildOptions
): RaidBuildModel {
  const board = layout.boards.find((item) => item.id === boardId);
  const raids = layout.raids.filter((raid) => raid.tier === boardId);
  if (!board || raids.length < 2) throw new Error("Нужна доска минимум с двумя рейдами.");
  const context: OptimizationContext = {
    saveFilters: board.saveFilters ?? [],
    boardName: board.name,
    mode: board.optimizationMode,
    catalog: options.catalog,
    targetBossIds: board.lootTargetBossIds ?? [],
    targetItemIds: board.lootTargetItemIds ?? [],
    lootPriorityLimit: options.lootPriorityLimit,
    now: options.now,
    region: options.region
  };
  const mode = optimizationModeFor(context);
  const mythic = mode === "mythic-progression";
  const lootScale = mythic && !hasExplicitLootTargets(context) ? 0.01 : 1;

  const playersById = new Map(layout.players.map((player) => [player.id, player]));
  const placedIds = new Set(raids.flatMap(playerIds));
  // A new, empty board has no attendance to keep: it is filled from the whole roster.
  const emptyBoard = placedIds.size === 0;
  const attendance = new Map<string, number>();
  for (const id of placedIds) {
    const player = playersById.get(id);
    if (player) attendance.set(player.accountId, (attendance.get(player.accountId) ?? 0) + 1);
  }
  const otherBoardIds = new Set(layout.raids.filter((raid) => raid.tier !== boardId).flatMap(playerIds));
  // Characters on another board of the same difficulty share its weekly lockout.
  const sameDifficultyIds = emptyBoard ? sameDifficultyPlayerIds(layout, boardId, mode) : new Set<string>();
  const rolesElsewhere = new Map<string, Set<RaidRoleKey>>();
  for (const raid of layout.raids) {
    if (raid.tier === boardId) continue;
    for (const role of ROLES) {
      for (const id of raid[role]) {
        const set = rolesElsewhere.get(id) ?? new Set<RaidRoleKey>();
        set.add(role);
        rolesElsewhere.set(id, set);
      }
    }
  }
  const candidates: Candidate[] = [];
  for (const player of layout.players) {
    if (!player.class) continue;
    const placed = placedIds.has(player.id);
    if (emptyBoard) {
      if (sameDifficultyIds.has(player.id)) continue;
    } else {
      if (!attendance.has(player.accountId)) continue;
      if (!placed && (!options.includeBench || otherBoardIds.has(player.id))) continue;
    }
    const extraRoles = placed ? [] : [
      ...(rolesElsewhere.get(player.id) ?? []),
      ...(TANK_SPECIALIZATIONS.has(player.specialization ?? "") ? ["tanks" as const] : []),
      ...(HEALER_SPECIALIZATIONS.has(player.specialization ?? "") ? ["healers" as const] : [])
    ];
    const roles = rolesFor(player, placed ? currentRole(raids, player.id) : null, extraRoles);
    if (roles.length === 0) continue;
    candidates.push({ player, index: candidates.length, roles });
  }
  const byAccount = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const list = byAccount.get(candidate.player.accountId) ?? [];
    list.push(candidate);
    byAccount.set(candidate.player.accountId, list);
  }
  const wantedByAccount = new Map([...byAccount].map(([accountId, list]) => [
    accountId,
    Math.min(emptyBoard ? list.length : attendance.get(accountId) ?? 0, list.length, raids.length)
  ]));

  const lp = new LpWriter();
  const raidCount = raids.length;
  const x = (c: number, r: number, role: RaidRoleKey) => `x_${c}_${r}_${role[0]}`;
  const inRaid = (candidate: Candidate, r: number): Array<[number, string]> =>
    candidate.roles.map((role) => [1, x(candidate.index, r, role)]);
  for (const candidate of candidates) {
    for (let r = 0; r < raidCount; r += 1) {
      for (const role of candidate.roles) lp.binaries.push(x(candidate.index, r, role));
    }
    lp.addConstraint(Array.from({ length: raidCount }, (_, r) => inRaid(candidate, r)).flat(), "<=", 1);
  }

  // An empty board can bring more characters than the raids hold; then the
  // raids are filled to the cap and the model picks who stays out.
  const requested = [...wantedByAccount.values()].reduce((sum, wanted) => sum + wanted, 0);
  const capacity = raidCount * (mythic ? MYTHIC_RAID_SIZE : FLEX_RAID_SIZE);
  const overCapacity = emptyBoard && requested > capacity;
  const totalPlaced = overCapacity ? capacity : requested;

  // Accounts: same attendance as now (empty board: every character, up to one
  // per raid), at most one character per raid.
  for (const [accountId, list] of byAccount) {
    const wanted = wantedByAccount.get(accountId) ?? 0;
    lp.addConstraint(list.flatMap((candidate) => Array.from({ length: raidCount }, (_, r) => inRaid(candidate, r)).flat()), overCapacity ? "<=" : "=", wanted);
    for (let r = 0; r < raidCount; r += 1) {
      lp.addConstraint(list.flatMap((candidate) => inRaid(candidate, r)), "<=", 1);
    }
  }
  if (overCapacity && mythic) {
    // Progression raids take the strongest characters first.
    for (const candidate of candidates) {
      const weight = MYTHIC_ITEM_LEVEL_WEIGHT * Math.max(0, candidate.player.averageItemLevel ?? 0);
      for (let r = 0; r < raidCount; r += 1) {
        for (const [, name] of inRaid(candidate, r)) lp.addObjective(weight, name);
      }
    }
  }
  const sizeLow = Math.floor(totalPlaced / raidCount);
  const sizeHigh = Math.ceil(totalPlaced / raidCount);
  const roleVars = (r: number, role: RaidRoleKey) => candidates
    .filter((candidate) => candidate.roles.includes(role))
    .map((candidate): [number, string] => [1, x(candidate.index, r, role)]);
  const VIABILITY = 1_000_000;
  for (let r = 0; r < raidCount; r += 1) {
    const all = candidates.flatMap((candidate) => inRaid(candidate, r));
    lp.addConstraint(all, ">=", sizeLow);
    lp.addConstraint(all, "<=", sizeHigh);
    const size = sizeHigh;
    const tankTarget = 2;
    const healerLow = mythic ? 4 : Math.max(2, Math.ceil(size / 6));
    const healerHigh = Math.min(RAID_SLOTS.healers, mythic ? 5 : Math.ceil(size / 4));
    lp.addConstraint(roleVars(r, "tanks"), "<=", mythic ? 2 : RAID_SLOTS.tanks);
    lp.addConstraint(roleVars(r, "healers"), "<=", healerHigh);
    lp.addConstraint(roleVars(r, "damagers"), "<=", RAID_SLOTS.damagers);
    // Soft lower bounds keep the model feasible when the roster lacks tanks or healers.
    const tankShort = `st_${r}`;
    const healerShort = `sh_${r}`;
    lp.addConstraint([...roleVars(r, "tanks"), [1, tankShort]], ">=", tankTarget);
    lp.addConstraint([...roleVars(r, "healers"), [1, healerShort]], ">=", healerLow);
    lp.addObjective(-VIABILITY * 5, tankShort);
    lp.addObjective(-VIABILITY * 3, healerShort);
  }

  // Raid effects: Bloodlust and battle res per raid, then buffs (core first in Heroic).
  const effects: RaidEffect[] = [...UTILITY_EFFECTS, ...(mythic ? ["Demonic Gateway" as RaidEffect] : []), ...ESSENTIAL_RAID_EFFECTS];
  effects.forEach((effect, effectIndex) => {
    const providers = candidates.filter((candidate) => getRaidEffectsForClass(candidate.player.class).includes(effect));
    if (providers.length === 0) return;
    const utility = UTILITY_EFFECTS.includes(effect) || effect === "Demonic Gateway";
    const weight = utility
      ? VIABILITY
      : mythic
        ? VIABILITY / 2
        : HEROIC_SPLIT_CORE_EFFECTS.includes(effect) ? VIABILITY / 2 : 20_000;
    for (let r = 0; r < raidCount; r += 1) {
      const covered = `e_${effectIndex}_${r}`;
      lp.bounds.push(` 0 <= ${covered} <= 1`);
      lp.addConstraint([[1, covered], ...providers.flatMap((candidate) => inRaid(candidate, r)).map(([, name]): [number, string] => [-1, name])], "<=", 0);
      lp.addObjective(weight, covered);
    }
  });

  // Composition: duplicate tank/healer classes and class stacking per raid.
  const classes = [...new Set(candidates.map((candidate) => candidate.player.class))];
  const compositionScale = mythic ? 50 : 1;
  classes.forEach((wowClass, classIndex) => {
    const ofClass = candidates.filter((candidate) => candidate.player.class === wowClass);
    const expectedOfClass = emptyBoard
      ? ofClass.length * totalPlaced / Math.max(1, candidates.length)
      : ofClass.reduce((sum, candidate) => sum + (placedIds.has(candidate.player.id) ? 1 : 0), 0);
    const expectedPerRaid = Math.ceil(expectedOfClass / raidCount);
    for (let r = 0; r < raidCount; r += 1) {
      for (const role of ["tanks", "healers"] as const) {
        const members = ofClass.filter((candidate) => candidate.roles.includes(role));
        if (members.length < 2) continue;
        const duplicate = `d${role[0]}_${classIndex}_${r}`;
        lp.addConstraint([...members.map((candidate): [number, string] => [1, x(candidate.index, r, role)]), [-1, duplicate]], "<=", 1);
        lp.addObjective(-(role === "tanks" ? 20_000 : 4_000) * compositionScale, duplicate);
      }
      if (ofClass.length > raidCount) {
        const excess = `cx_${classIndex}_${r}`;
        lp.addConstraint([...ofClass.flatMap((candidate) => inRaid(candidate, r)), [-1, excess]], "<=", Math.max(1, expectedPerRaid));
        lp.addObjective(-60 * compositionScale, excess);
      }
    }
  });

  // Main healers (P1) spread across raids.
  const mainHealers = candidates.filter((candidate) => candidate.roles.includes("healers") && lootPriorityOf(candidate.player) === 1);
  if (mainHealers.length > 0) {
    const cap = Math.ceil(mainHealers.length / raidCount);
    for (let r = 0; r < raidCount; r += 1) {
      const over = `mh_${r}`;
      lp.addConstraint([...mainHealers.map((candidate): [number, string] => [1, x(candidate.index, r, "healers")]), [-1, over]], "<=", cap);
      lp.addObjective(-300_000, over);
      if (mainHealers.length >= raidCount) {
        const gap = `mg_${r}`;
        lp.addConstraint([...mainHealers.map((candidate): [number, string] => [1, x(candidate.index, r, "healers")]), [1, gap]], ">=", 1);
        lp.addObjective(-300_000, gap);
      }
    }
  }

  // Loot: first and second recipient of every expected drop in every raid.
  const matrix = getItemNeedMatrix(playersById, context);
  const perItem = options.recipientsPerItem ?? 6;
  const averageSize = totalPlaced / raidCount;
  matrix.drops.forEach((_, dropIndex) => {
    const rate = matrix.dropRate(dropIndex, averageSize);
    if (rate <= 0) return;
    const values = candidates.flatMap((candidate) => {
      const score = matrix.scoresByPlayer.get(candidate.player.id)?.[dropIndex] ?? 0;
      if (score <= 0) return [];
      const preferred = matrix.preferredByPlayer.get(candidate.player.id)?.[dropIndex] ?? false;
      const primary = matrix.primaryTargetsByPlayer.get(candidate.player.id)?.[dropIndex] ?? false;
      const value = score * rate * waveWeight(lootPriorityOf(candidate.player), options.lootPriorityLimit)
        * (preferred ? 1 : 0.5) * (primary ? 1.5 : 1) * lootScale;
      return value > 0.01 ? [{ candidate, value }] : [];
    }).sort((left, right) => right.value - left.value).slice(0, perItem);
    if (values.length === 0) return;
    for (let r = 0; r < raidCount; r += 1) {
      const first: Array<[number, string]> = [];
      const second: Array<[number, string]> = [];
      for (const { candidate, value } of values) {
        const z1 = `z_${dropIndex}_${r}_${candidate.index}`;
        const z2 = `y_${dropIndex}_${r}_${candidate.index}`;
        lp.bounds.push(` 0 <= ${z1} <= 1`, ` 0 <= ${z2} <= 1`);
        lp.addObjective(value, z1);
        lp.addObjective(value * 0.35, z2);
        lp.addConstraint([[1, z1], [1, z2], ...inRaid(candidate, r).map(([, name]): [number, string] => [-1, name])], "<=", 0);
        first.push([1, z1]);
        second.push([1, z2]);
      }
      lp.addConstraint(first, "<=", 1);
      if (second.length > 1) lp.addConstraint(second, "<=", 1);
    }
  });

  // Stability: keep characters where they already are unless a move buys something real.
  const stability = options.stabilityWeight ?? (mythic ? 20 : 100);
  for (const candidate of candidates) {
    raids.forEach((raid, r) => {
      for (const role of candidate.roles) {
        if (raid[role].includes(candidate.player.id)) lp.addObjective(stability, x(candidate.index, r, role));
      }
    });
  }

  const accountOrder = new Map(layout.accounts.map((account, index) => [account.id, index]));
  const decode = (columns: Record<string, { Primal: number }>): Raid[] => raids.map((raid, r) => {
    const next: Raid = { ...raid, tanks: [], healers: [], damagers: [] };
    const chosen = candidates.flatMap((candidate) => candidate.roles
      .filter((role) => (columns[x(candidate.index, r, role)]?.Primal ?? 0) > 0.5)
      .map((role) => ({ candidate, role })));
    chosen.sort((left, right) =>
      (accountOrder.get(left.candidate.player.accountId) ?? 0) - (accountOrder.get(right.candidate.player.accountId) ?? 0));
    for (const { candidate, role } of chosen) next[role].push(candidate.player.id);
    return next;
  });

  return {
    lp: lp.toString(),
    mode,
    variableCount: lp.binaries.length + lp.bounds.length,
    constraintCount: lp.constraintCount,
    decode
  };
}

export function solveRaidAssembly(
  highs: HighsLike,
  layout: RaidLayoutState,
  boardId: string,
  options: RaidBuildOptions & { timeLimitSeconds?: number }
): RaidBuildResult {
  const model = buildRaidAssemblyModel(layout, boardId, options);
  const solution = highs.solve(model.lp, {
    time_limit: options.timeLimitSeconds ?? 25,
    mip_rel_gap: 0.002,
    output_flag: false
  });
  const usable = solution.Status === "Optimal" || (solution.Status === "Time limit reached" && Object.keys(solution.Columns).length > 0);
  if (!usable) throw new Error(`Решатель не нашёл состав: ${solution.Status}`);
  return {
    raids: model.decode(solution.Columns),
    status: solution.Status,
    objective: solution.ObjectiveValue,
    mode: model.mode
  };
}
