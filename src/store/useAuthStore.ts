import { create } from "zustand";
import {
  changeOwnPassword,
  fetchAuthSession,
  loginWithPassword,
  logoutSession,
  type AuthRole
} from "../services/authApi";

export type { AuthRole } from "../services/authApi";

interface AuthState {
  role: AuthRole | null;
  username: string | null;
  rosterAccountId: string | null;
  mustChangePassword: boolean;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  login: (role: AuthRole, password: string, username?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  canEditAccount: (accountId: string, nickname?: string) => boolean;
}

function usernameMatches(left: string, right: string): boolean {
  return left.trim().toLocaleLowerCase("ru-RU") === right.trim().toLocaleLowerCase("ru-RU");
}

export const useAuthStore = create<AuthState>((set, get) => ({
  role: null,
  username: null,
  rosterAccountId: null,
  mustChangePassword: false,
  hydrated: false,

  hydrate: async () => {
    const session = await fetchAuthSession();
    set({
      role: session?.role ?? null,
      username: session?.username ?? null,
      rosterAccountId: session?.rosterAccountId ?? null,
      mustChangePassword: session?.mustChangePassword === true,
      hydrated: true
    });
  },

  login: async (role, password, username) => {
    const session = await loginWithPassword(role, password, username);
    if (!session) return false;
    set({
      role: session.role,
      username: session.username,
      rosterAccountId: session.rosterAccountId ?? null,
      mustChangePassword: session.mustChangePassword === true,
      hydrated: true
    });
    return true;
  },

  changePassword: async (currentPassword, newPassword) => {
    const result = await changeOwnPassword(currentPassword, newPassword);
    if (!result.ok) return result;
    set({
      role: result.session.role,
      username: result.session.username,
      rosterAccountId: result.session.rosterAccountId ?? null,
      mustChangePassword: result.session.mustChangePassword === true,
      hydrated: true
    });
    return { ok: true };
  },

  logout: async () => {
    await logoutSession();
    set({ role: null, username: null, rosterAccountId: null, mustChangePassword: false, hydrated: true });
  },

  canEditAccount: (accountId, nickname = "") => {
    const { role, username, rosterAccountId } = get();
    if (role === "admin") return true;
    if (role !== "user") return false;
    if (rosterAccountId) return rosterAccountId === accountId;
    return role === "user" && Boolean(username) && usernameMatches(nickname, username!);
  }
}));
