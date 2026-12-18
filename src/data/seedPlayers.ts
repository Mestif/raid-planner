import type { WowClass, TierToken } from "../utils/classColors";

export interface SeedPlayer {
  name: string;
  class: WowClass;
  tierToken: TierToken;
}

/** Demo roster with fictional character names */
export const SEED_PLAYERS: SeedPlayer[] = [
  { name: "Aldren", class: "Mage", tierToken: "M1" },
  { name: "Brisa", class: "Rogue", tierToken: "Z1" },
  { name: "Corvath", class: "Hunter", tierToken: "V1" },
  { name: "Dunmor", class: "Shaman", tierToken: "V1" },
  { name: "Elowen", class: "Death Knight", tierToken: "D1" },
  { name: "Faelan", class: "Warlock", tierToken: "M1" },
  { name: "Garrik", class: "Rogue", tierToken: "Z1" },
  { name: "Hesper", class: "Warlock", tierToken: "Z1" },
  { name: "Ilvra", class: "Druid", tierToken: "Z1" },
  { name: "Jorund", class: "Mage", tierToken: "M1" },
  { name: "Kestrel", class: "Warlock", tierToken: "M1" },
  { name: "Lunara", class: "Demon Hunter", tierToken: "D1" },
  { name: "Morvain", class: "Mage", tierToken: "M1" },
  { name: "Nyssa", class: "Death Knight", tierToken: "D1" },
  { name: "Orrin", class: "Shaman", tierToken: "V1" },
  { name: "Pellam", class: "Monk", tierToken: "D1" },
  { name: "Quilla", class: "Priest", tierToken: "V1" },
  { name: "Rhydian", class: "Rogue", tierToken: "Z1" },
  { name: "Sorrel", class: "Death Knight", tierToken: "D1" },
  { name: "Talwyn", class: "Paladin", tierToken: "M1" },
  { name: "Ulric", class: "Evoker", tierToken: "V1" },
  { name: "Vesna", class: "Paladin", tierToken: "M1" },
  { name: "Wrenna", class: "Warrior", tierToken: "D1" },
  { name: "Xandor", class: "Hunter", tierToken: "V1" },
  { name: "Yselle", class: "Warlock", tierToken: "Z1" },
  { name: "Zarek", class: "Shaman", tierToken: "V1" }
];
