/** WoW: Forever (realmless, Classic-era) helpers shared by the planner UI. */
import type { GameId, LootProfile, Player, RaidBoardTab } from "../store/useRaidStore";
import type { WowClass } from "./classColors";

export const ACTIVE_GAME_STORAGE_KEY = "wow-active-game";

export const GAME_LABELS: Record<GameId, string> = {
  retail: "Midnight",
  forever: "WoW Forever"
};

/** Classes available in WoW: Forever (Classic era). */
export const FOREVER_CLASSES: WowClass[] = [
  "Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid"
];

export const FOREVER_ROLE_OPTIONS: Array<{ value: LootProfile; label: string }> = [
  { value: "unassigned", label: "Не указана" },
  { value: "tank", label: "Танк" },
  { value: "healer", label: "Лекарь" },
  { value: "melee", label: "Боец ближнего боя" },
  { value: "ranged", label: "Стрелок" },
  { value: "caster", label: "Заклинатель" }
];

export function isForeverPlayer(player: Pick<Player, "game"> | null | undefined): boolean {
  return player?.game === "forever";
}

export function isForeverBoard(board: Pick<RaidBoardTab, "game"> | null | undefined): boolean {
  return board?.game === "forever";
}

export function gameOfPlayer(player: Pick<Player, "game"> | null | undefined): GameId {
  return isForeverPlayer(player) ? "forever" : "retail";
}

export function gameOfBoard(board: Pick<RaidBoardTab, "game"> | null | undefined): GameId {
  return isForeverBoard(board) ? "forever" : "retail";
}

/** Retail needs a realm, Forever a surname, before the Armory can be asked. */
export function hasArmoryIdentity(player: Pick<Player, "game" | "realm" | "surname">): boolean {
  return isForeverPlayer(player) ? Boolean(player.surname?.trim()) : Boolean(player.realm?.trim());
}

export function armoryIdentityHint(player: Pick<Player, "game">): string {
  return isForeverPlayer(player) ? "Сначала укажите фамилию" : "Сначала укажите сервер";
}

/** "Name-realm" for retail, "Name Surname" for Forever. */
export function characterIdentityLabel(player: Pick<Player, "game" | "name" | "realm" | "surname">): string {
  if (isForeverPlayer(player)) return [player.name, player.surname].filter(Boolean).join(" ");
  return player.realm ? `${player.name}-${player.realm}` : player.name;
}
