import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import type { Account, BoardSaveFilter, Player, Raid, RaidSlotType } from "../store/useRaidStore";
import { getPlayerReadinessIssues } from "../utils/playerStatus";
import { PlayerCard } from "./PlayerCard";
import type { PlayerCardDensity } from "./PlayerCard";
import type { TierPriority } from "../utils/classColors";

interface Placement {
  player: Player;
  role: RaidSlotType;
}

const ROLE_LABELS: Record<RaidSlotType, string> = {
  tanks: "Танк",
  damagers: "Боец",
  healers: "Лекарь"
};

function raidPlayerIds(raid: Raid): string[] {
  return [...raid.tanks, ...raid.damagers, ...raid.healers].filter(Boolean);
}

interface RaidMatrixProps {
  accounts: Account[];
  players: Player[];
  raids: Raid[];
  locked: boolean;
  getCanMovePlayer: (player: Player) => boolean;
  saveFilters: BoardSaveFilter[];
  density: PlayerCardDensity;
  priorityHighlightLimit: TierPriority;
  onMovePrevious?: (raidId: string) => void;
  onMoveNext?: (raidId: string) => void;
  onAssign: (accountId: string, raidId: string, initialPlayerId?: string) => void;
  onOpenGear?: (player: Player) => void;
}

export function RaidMatrix({ accounts, players, raids, locked, getCanMovePlayer, saveFilters, density, priorityHighlightLimit, onMovePrevious, onMoveNext, onAssign, onOpenGear }: RaidMatrixProps) {
  const playersById = new Map(players.map((player) => [player.id, player]));
  const accountPlayers = new Map<string, Player[]>();
  for (const player of players) {
    const list = accountPlayers.get(player.accountId) ?? [];
    list.push(player);
    accountPlayers.set(player.accountId, list);
  }

  const placements = new Map<string, Placement>();
  for (const raid of raids) {
    for (const role of ["tanks", "damagers", "healers"] as const) {
      for (const playerId of raid[role]) {
        const player = playersById.get(playerId);
        if (player) placements.set(`${player.accountId}::${raid.id}`, { player, role });
      }
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto scrollbar-thin">
      <table className="min-w-max border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-20">
          <tr>
            <th className="sticky left-0 z-30 w-[210px] min-w-[210px] border-b border-r border-neutral-700 bg-neutral-900 px-3 py-2 text-left font-medium text-gray-300">
              Игрок
            </th>
            {raids.map((raid, raidIndex) => {
              const playerIds = raidPlayerIds(raid);
              const raidPlayers = playerIds.map((id) => playersById.get(id)).filter((player): player is Player => Boolean(player));
              const ilvls = raidPlayers.map((player) => player.averageItemLevel).filter((value): value is number => typeof value === "number");
              const average = ilvls.length > 0 ? Math.round(ilvls.reduce((sum, value) => sum + value, 0) / ilvls.length) : null;
              const issueCount = raidPlayers.reduce((sum, player) => sum + (getPlayerReadinessIssues(player, saveFilters).length > 0 ? 1 : 0), 0);
              return (
                <th key={raid.id} className={`${density === "compact" ? "w-[210px] min-w-[210px]" : "w-[264px] min-w-[264px]"} border-b border-r border-neutral-700 bg-neutral-900 px-3 py-2 text-left`}>
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="truncate font-semibold text-gray-100">{raid.name}</div>
                    {!locked && (onMovePrevious || onMoveNext) && raids.length > 1 && (
                      <div className="inline-flex shrink-0 overflow-hidden rounded border border-neutral-700 bg-neutral-950">
                        <button
                          type="button"
                          disabled={raidIndex === 0}
                          onClick={() => onMovePrevious?.(raid.id)}
                          className="inline-flex h-5 w-5 items-center justify-center text-gray-400 hover:bg-neutral-700 hover:text-white disabled:cursor-not-allowed disabled:text-gray-700"
                          title={raidIndex === 0 ? "Уже первый" : "Переместить рейд левее"}
                          aria-label="Переместить рейд левее"
                        >
                          <ArrowLeft size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={raidIndex === raids.length - 1}
                          onClick={() => onMoveNext?.(raid.id)}
                          className="inline-flex h-5 w-5 items-center justify-center border-l border-neutral-700 text-gray-400 hover:bg-neutral-700 hover:text-white disabled:cursor-not-allowed disabled:text-gray-700"
                          title={raidIndex === raids.length - 1 ? "Уже последний" : "Переместить рейд правее"}
                          aria-label="Переместить рейд правее"
                        >
                          <ArrowRight size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[10px] font-normal text-gray-500">
                    <span>{playerIds.length} чел.</span>
                    {average != null && <span>ilvl {average}</span>}
                    {issueCount > 0 && <span className="text-amber-300">{issueCount} с сейвом</span>}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {accounts.map((account, accountIndex) => {
            const chars = accountPlayers.get(account.id) ?? [];
            const canAssign = !locked && chars.some(getCanMovePlayer);
            return (
              <tr key={account.id} className={accountIndex % 2 === 0 ? "bg-neutral-950/30" : "bg-neutral-900/20"}>
                <th className="sticky left-0 z-10 border-b border-r border-neutral-800 bg-neutral-900 px-3 py-2 text-left">
                  <div className="truncate font-medium text-gray-200">{account.nickname || "Без имени"}</div>
                  <div className="mt-0.5 text-[10px] font-normal text-gray-500">{chars.length} персонажей</div>
                </th>
                {raids.map((raid) => {
                  const placement = placements.get(`${account.id}::${raid.id}`);
                  return (
                    <td key={raid.id} className={`border-b border-r border-neutral-800 align-middle ${density === "compact" ? "p-1" : "p-1.5"}`}>
                      {placement ? (
                        <PlayerCard
                          player={placement.player}
                          draggable={false}
                          canEdit={canAssign && getCanMovePlayer(placement.player)}
                          canDelete={false}
                          onOpenGear={onOpenGear}
                          onAssign={canAssign ? () => onAssign(account.id, raid.id, placement.player.id) : undefined}
                          tooltipTitle={`${ROLE_LABELS[placement.role]} · ${account.nickname || placement.player.name}`}
                          density={density}
                          priorityHighlightLimit={priorityHighlightLimit}
                          lockoutFilters={saveFilters}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={!canAssign}
                          onClick={() => onAssign(account.id, raid.id)}
                          className={`flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-neutral-700 text-[11px] text-gray-500 hover:border-neutral-500 hover:bg-neutral-800 hover:text-gray-300 disabled:cursor-not-allowed disabled:opacity-40 ${density === "compact" ? "h-7" : "h-9"}`}
                        >
                          <Plus size={13} /> Назначить
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
