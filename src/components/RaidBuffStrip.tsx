import { memo } from "react";
import type { BoardOptimizationMode, Player } from "../store/useRaidStore";
import { RAID_EFFECT_LABELS_RU, type RaidEffect } from "../utils/splitOptimizer";
import { getRaidEffectCoverage } from "../utils/raidEffectCoverage";

const SHORT_LABELS: Partial<Record<RaidEffect, string>> = {
  Bloodlust: "BL",
  "Combat Resurrection": "БР",
  "Demonic Gateway": "Порт",
  "Battle Shout": "АП",
  "Arcane Intellect": "Инт",
  Fortitude: "Вын",
  "Mark of the Wild": "Унив",
  "Mystic Touch": "Физ",
  "Chaos Brand": "Маг",
  Skyfury: "Маст",
  "Hunter's Mark": "Метка",
  "Devotion Aura": "Аура",
  "Atrophic Poison": "Яд",
  "Blessing of the Bronze": "Бронз"
};

export const RaidBuffStrip = memo(function RaidBuffStrip({
  players,
  mode
}: {
  players: Player[];
  mode: BoardOptimizationMode;
}) {
  const coverage = getRaidEffectCoverage(players, mode);
  const missingRequired = coverage.filter((item) => item.required && item.providers.length === 0);
  const summary = missingRequired.length === 0
    ? "Все обязательные утилиты и баффы на месте"
    : `Не хватает: ${missingRequired.map((item) => RAID_EFFECT_LABELS_RU[item.effect]).join(", ")}`;
  const presentTitle = coverage
    .filter((item) => item.providers.length > 0)
    .map((item) => `${RAID_EFFECT_LABELS_RU[item.effect]}: ${item.providers.map((player) => player.name).join(", ")}`)
    .join("\n");
  if (missingRequired.length === 0) {
    return (
      <div className="flex items-center" aria-label={`Баффы и утилиты рейда. ${summary}`}>
        <span
          title={`${summary}\n\n${presentTitle}`}
          className="rounded border border-emerald-700/50 bg-emerald-500/10 px-1.5 py-px text-[10px] font-semibold leading-4 text-emerald-300"
        >
          ✓ баффы
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-0.5" aria-label={`Баффы и утилиты рейда. ${summary}`}>
      {missingRequired.map(({ effect }) => (
        <span
          key={effect}
          title={`${RAID_EFFECT_LABELS_RU[effect]}: нет в рейде (обязательно)`}
          className="rounded border border-red-500/60 bg-red-500/15 px-1.5 py-px text-[10px] font-semibold leading-4 text-red-200"
        >
          {SHORT_LABELS[effect] ?? effect}
        </span>
      ))}
    </div>
  );
});
