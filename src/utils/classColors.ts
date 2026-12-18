export type WowClass =
  | "Warrior"
  | "Paladin"
  | "Hunter"
  | "Rogue"
  | "Priest"
  | "Death Knight"
  | "Shaman"
  | "Mage"
  | "Warlock"
  | "Monk"
  | "Druid"
  | "Demon Hunter"
  | "Evoker";

/** Буква семейства тира + порядок персонажа аккаунта (1–8). */
export type TierPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type TierFamilyCode = "M" | "V" | "Z" | "D";
export type TierToken = `${TierFamilyCode}${TierPriority}` | null;

export const TIER_PRIORITIES = [1, 2, 3, 4, 5, 6, 7, 8] as const satisfies readonly TierPriority[];
export const TIER_TOKENS: Exclude<TierToken, null>[] = (["M", "V", "Z", "D"] as const)
  .flatMap((family) => TIER_PRIORITIES.map((priority) => `${family}${priority}` as Exclude<TierToken, null>));

export const CLASS_COLORS: Record<WowClass, string> = {
  Warrior: "#C79C6E",
  Paladin: "#F58CBA",
  Hunter: "#ABD473",
  Rogue: "#FFF569",
  Priest: "#FFFFFF",
  "Death Knight": "#C41F3B",
  Shaman: "#0070DE",
  Mage: "#69CCF0",
  Warlock: "#9482C9",
  Monk: "#00FF96",
  Druid: "#FF7D0A",
  "Demon Hunter": "#A330C9",
  Evoker: "#33937F"
};

/** Слаги для иконок классов на Wowhead (wow.zamimg.com): large/classicon_{slug}.jpg */
const WOWHEAD_CLASS_ICON_SLUGS: Record<WowClass, string> = {
  Warrior: "warrior",
  Paladin: "paladin",
  Hunter: "hunter",
  Rogue: "rogue",
  Priest: "priest",
  "Death Knight": "deathknight",
  Shaman: "shaman",
  Mage: "mage",
  Warlock: "warlock",
  Monk: "monk",
  Druid: "druid",
  "Demon Hunter": "demonhunter",
  Evoker: "evoker"
};

const WOWHEAD_ICON_BASE = "https://wow.zamimg.com/images/wow/icons/large";

/** URL иконки класса (Wowhead CDN, по имени класса). Пустой класс — не используется (в UI показываем —). */
export function getClassIconUrl(wowClass: WowClass | PlayerClassDisplay): string {
  if (wowClass === EMPTY_CLASS) return "";
  const slug = WOWHEAD_CLASS_ICON_SLUGS[wowClass as WowClass] ?? "warrior";
  return `${WOWHEAD_ICON_BASE}/classicon_${slug}.jpg`;
}

/** Класс «не выбран» для только что добавленных персонажей. */
export const EMPTY_CLASS = "" as const;
export type PlayerClassDisplay = WowClass | typeof EMPTY_CLASS;

/** Цвет карточки для персонажа без класса (прозрачный/нейтральный). */
export const EMPTY_CLASS_COLOR = "transparent";

export function getReadableTextColor(hexColor: string): string {
  if (hexColor === "transparent" || !hexColor) return "#9ca3af";
  const hex = hexColor.replace("#", "");
  if (hex.length !== 6) {
    return "#000000";
  }

  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;

  const [R, G, B] = [r, g, b].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );

  const luminance = 0.2126 * R + 0.7152 * G + 0.0722 * B;

  return luminance > 0.5 ? "#000000" : "#FFFFFF";
}

/** Цвет обводки с максимальным контрастом к фону (для выделения тира). */
export function getContrastRingColor(hexColor: string): string {
  if (hexColor === "transparent" || !hexColor) return "rgba(255,255,255,0.9)";
  const hex = hexColor.replace("#", "");
  if (hex.length !== 6) return "#ffffff";
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const [R, G, B] = [r, g, b].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  const luminance = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  return luminance > 0.5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)";
}
