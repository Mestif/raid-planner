import { useCallback, useEffect, useState } from "react";
import {
  ARMORY_MANUAL_REFRESH_EVENT,
  emitOperation,
  flushBoardSync
} from "../services/boardSync";
import {
  fetchCharacterGear,
  fetchManualArmoryRefreshStatus,
  refreshCharacterFromArmory
} from "../services/wowArmory";
import { useRaidStore, type Player } from "../store/useRaidStore";
import { CLASS_COLORS, type WowClass } from "../utils/classColors";
import { saveBackup } from "../utils/backup";
import { setCachedGear } from "../utils/gearCache";
import { snapshotRaidLayout } from "./useLayoutSync";
import { getArmoryProfileUpdates } from "../utils/playerLoot";
import { hasArmoryIdentity, isForeverPlayer } from "../utils/foreverGame";

const ARMORY_DELAY_MS = 600;

function prioritizeMissingGear(players: Player[]): Player[] {
  return [...players].sort((left, right) => {
    const leftMissing = left.averageItemLevel == null || left.averageItemLevel === 0;
    const rightMissing = right.averageItemLevel == null || right.averageItemLevel === 0;
    if (leftMissing && !rightMissing) return -1;
    if (!leftMissing && rightMissing) return 1;
    return 0;
  });
}

async function refreshPlayerViaAdminProxy(player: Player): Promise<void> {
  const result = await fetchCharacterGear(
    player.name,
    player.realm.trim(),
    isForeverPlayer(player) ? { surname: player.surname ?? "" } : undefined
  );
  const cachedGear = {
    averageItemLevel: result.averageItemLevel,
    ...(result.maximumItemLevel != null ? { maximumItemLevel: result.maximumItemLevel } : {}),
    tierPieces: result.tierPieces,
    items: result.items,
    setBonuses: result.setBonuses
  };
  const apiClass = result.characterClass?.trim();
  const wowClass: WowClass | undefined = apiClass
    ? (Object.keys(CLASS_COLORS) as WowClass[]).find(
        (candidate) => candidate.toLowerCase() === apiClass.toLowerCase()
      )
    : undefined;
  const profileUpdates = getArmoryProfileUpdates(
    { class: wowClass ?? player.class, lootProfileLocked: player.lootProfileLocked },
    result.specialization,
    result.specializationRole
  );
  const updates = {
    averageItemLevel: result.averageItemLevel,
    ...(result.maximumItemLevel != null ? { maximumItemLevel: result.maximumItemLevel } : {}),
    tierPieces: result.tierPieces,
    cachedGear,
    ...(result.characterLevel != null ? { characterLevel: result.characterLevel } : {}),
    ...(result.guildName ? { guildName: result.guildName } : {}),
    ...(result.lastLoginAt != null ? { lastLoginAt: result.lastLoginAt } : {}),
    ...(result.armoryUpdatedAt != null ? { armoryUpdatedAt: result.armoryUpdatedAt } : {}),
    ...(result.profileUpdatedAt != null ? { profileUpdatedAt: result.profileUpdatedAt } : {}),
    ...(result.mythicPlusProfile ? { mythicPlusProfile: result.mythicPlusProfile } : {}),
    ...(wowClass ? { class: wowClass } : {}),
    ...profileUpdates,
    ...(result.lockoutStatus && result.raidLockouts && result.lockoutUpdatedAt
      ? {
          lockoutStatus: result.lockoutStatus,
          raidLockouts: result.raidLockouts,
          lockoutUpdatedAt: result.lockoutUpdatedAt
        }
      : {})
  };
  useRaidStore.getState().updatePlayer(player.id, updates);
  setCachedGear(player.id, cachedGear);
  await emitOperation({ type: "UPDATE_PLAYER", playerId: player.id, updates });
}

function delay(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ARMORY_DELAY_MS));
}

export function useArmoryRefresh(onBackupsChanged: () => void) {
  const [armoryRefreshLoading, setArmoryRefreshLoading] = useState(false);
  const [refreshingAccountId, setRefreshingAccountId] = useState<string | null>(null);
  const [refreshingPlayerId, setRefreshingPlayerId] = useState<string | null>(null);
  const [playerRefreshNextAllowedAt, setPlayerRefreshNextAllowedAt] = useState<Record<string, number>>({});
  const [manualRefreshNow, setManualRefreshNow] = useState(Date.now());

  useEffect(() => {
    let cancelled = false;
    void fetchManualArmoryRefreshStatus().then((status) => {
      if (cancelled || !status) return;
      setManualRefreshNow(status.serverNow);
      setPlayerRefreshNextAllowedAt(Object.fromEntries(
        Object.entries(status.players).map(([playerId, value]) => [playerId, value.nextAllowedAt])
      ));
    });
    const timer = window.setInterval(() => setManualRefreshNow(Date.now()), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onManualRefresh = (event: Event) => {
      const detail = (event as CustomEvent<{
        playerId?: string;
        nextAllowedAt?: number;
      }>).detail;
      if (!detail?.playerId || typeof detail.nextAllowedAt !== "number") return;
      setPlayerRefreshNextAllowedAt((current) => ({
        ...current,
        [detail.playerId!]: detail.nextAllowedAt!
      }));
      setManualRefreshNow(Date.now());
    };
    window.addEventListener(ARMORY_MANUAL_REFRESH_EVENT, onManualRefresh);
    return () => window.removeEventListener(ARMORY_MANUAL_REFRESH_EVENT, onManualRefresh);
  }, []);

  const finishRefresh = useCallback(async () => {
    await flushBoardSync();
    saveBackup(snapshotRaidLayout());
    onBackupsChanged();
  }, [onBackupsChanged]);

  const refreshAll = useCallback(async (silent = false, include: (player: Player) => boolean = () => true) => {
    if (!silent) setArmoryRefreshLoading(true);
    try {
      const players = prioritizeMissingGear(
        useRaidStore.getState().players.filter((player) => hasArmoryIdentity(player) && include(player))
      );
      for (const player of players) {
        try {
          await refreshPlayerViaAdminProxy(player);
        } catch {
          // One missing character must not stop a guild-wide refresh.
        }
        await delay();
      }
      await finishRefresh();
    } finally {
      if (!silent) setArmoryRefreshLoading(false);
    }
  }, [finishRefresh]);

  const refreshAccount = useCallback(async (accountId: string) => {
    setRefreshingAccountId(accountId);
    try {
      const players = prioritizeMissingGear(
        useRaidStore.getState().players.filter(
          (player) => player.accountId === accountId && hasArmoryIdentity(player)
        )
      );
      if (players.length === 0) {
        alert("Укажите сервер (для WoW Forever — фамилию) у персонажей для подтягивания из Армори.");
        return;
      }
      for (const player of players) {
        try {
          await refreshPlayerViaAdminProxy(player);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (message.includes("503") || message.includes("not configured")) {
            alert("API ключи не настроены на сервере. Попросите админа указать их в API настройках.");
            break;
          }
        }
        await delay();
      }
      await finishRefresh();
    } finally {
      setRefreshingAccountId(null);
    }
  }, [finishRefresh]);

  const refreshPlayer = useCallback(async (playerId: string) => {
    if (refreshingPlayerId) return;
    setRefreshingPlayerId(playerId);
    try {
      const result = await refreshCharacterFromArmory(playerId);
      const nextAllowedAt = result.nextAllowedAt;
      if (typeof nextAllowedAt === "number") {
        setPlayerRefreshNextAllowedAt((current) => ({ ...current, [playerId]: nextAllowedAt }));
      }
      setManualRefreshNow(Date.now());
      if (!result.ok) {
        const waitMinutes = result.retryAfterMs
          ? Math.max(1, Math.ceil(result.retryAfterMs / 60_000))
          : null;
        alert(waitMinutes ? `${result.error}. Доступно через ${waitMinutes} мин.` : result.error);
      }
    } finally {
      setRefreshingPlayerId(null);
    }
  }, [refreshingPlayerId]);

  return {
    armoryRefreshLoading,
    refreshingAccountId,
    refreshingPlayerId,
    playerRefreshNextAllowedAt,
    manualRefreshNow,
    refreshAll,
    refreshAccount,
    refreshPlayer
  };
}
