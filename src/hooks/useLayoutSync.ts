import { useEffect, useRef } from "react";
import type { AuthRole } from "../services/authApi";
import {
  connectBoardSync,
  disconnectBoardSync,
  hasPendingOps,
  isBoardSyncConnected
} from "../services/boardSync";
import { SEED_PLAYERS } from "../data/seedPlayers";
import { useRaidStore, type RaidLayoutState } from "../store/useRaidStore";
import { fetchLayout, saveLayout } from "../utils/api";
import { loadFromStorage, saveToStorage } from "../utils/storage";
import { LAYOUT_SCHEMA_VERSION } from "../../shared/domain";

function normalizeLegacyTier(tier: string | null): RaidLayoutState["players"][number]["tierToken"] {
  if (tier === "M" || tier === "V" || tier === "Z" || tier === "D") return `${tier}1`;
  return tier as RaidLayoutState["players"][number]["tierToken"];
}

export function snapshotRaidLayout(): RaidLayoutState {
  const state = useRaidStore.getState();
  return {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    accounts: state.accounts,
    players: state.players,
    boards: state.boards,
    raids: state.raids,
    bench: state.bench,
    rosterOrder: state.bench,
    boardVersions: state.boardVersions,
    rosterVersion: state.rosterVersion,
    version: state.layoutVersion ?? undefined
  };
}

export function applyRaidLayout(layout: RaidLayoutState): void {
  useRaidStore.getState().importLayout({
    ...layout,
    players: layout.players.map((player) => ({
      ...player,
      tierToken: normalizeLegacyTier(player.tierToken)
    }))
  });
}

export function useLayoutSync(role: AuthRole): void {
  const seededRef = useRef(false);

  useEffect(() => {
    connectBoardSync();
    return () => disconnectBoardSync();
  }, [role]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const fromServer = await fetchLayout();
      if (cancelled) return;
      if (fromServer) {
        applyRaidLayout(fromServer);
        saveToStorage(fromServer);
        return;
      }

      const stored = loadFromStorage<RaidLayoutState>();
      const storedIsValid =
        stored &&
        Array.isArray(stored.accounts) &&
        Array.isArray(stored.players) &&
        Array.isArray(stored.raids) &&
        Array.isArray(stored.bench);
      if (storedIsValid) {
        applyRaidLayout(stored);
        if (role === "admin") {
          const initialized = await saveLayout(stored);
          if (initialized.ok && initialized.version != null) {
            useRaidStore.setState({
              layoutVersion: initialized.version,
              boardVersions: initialized.boardVersions ?? useRaidStore.getState().boardVersions,
              rosterVersion: initialized.rosterVersion ?? useRaidStore.getState().rosterVersion
            });
          }
        }
        return;
      }

      if (role !== "admin" || seededRef.current || useRaidStore.getState().players.length > 0) return;
      const addPlayer = useRaidStore.getState().addPlayer;
      for (const player of SEED_PLAYERS) {
        addPlayer({
          nickname: player.name,
          server: "",
          name: player.name,
          class: player.class,
          tierToken: player.tierToken
        });
      }
      seededRef.current = true;
      const initialized = await saveLayout(snapshotRaidLayout());
      if (initialized.ok && initialized.version != null) {
        useRaidStore.setState({
          layoutVersion: initialized.version,
          boardVersions: initialized.boardVersions ?? useRaidStore.getState().boardVersions,
          rosterVersion: initialized.rosterVersion ?? useRaidStore.getState().rosterVersion
        });
      }
    })();
    return () => { cancelled = true; };
  }, [role]);

  useEffect(() => {
    const interval = window.setInterval(async () => {
      if (isBoardSyncConnected()) return;
      const fromServer = await fetchLayout();
      if (!fromServer) return;
      const localVersion = useRaidStore.getState().layoutVersion;
      if (localVersion == null || fromServer.version == null || fromServer.version > localVersion) {
        applyRaidLayout(fromServer);
        saveToStorage(fromServer);
      }
    }, 4_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let timeout: number | null = null;
    const unsubscribe = useRaidStore.subscribe(() => {
      if (timeout != null) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        timeout = null;
        saveToStorage(snapshotRaidLayout());
      }, 300);
    });
    return () => {
      unsubscribe();
      if (timeout != null) window.clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasPendingOps()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
