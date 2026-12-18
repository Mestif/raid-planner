export type AuthRole = "admin" | "user";

export interface AuthSession {
  role: AuthRole;
  username: string | null;
  rosterAccountId: string | null;
  /** Пароль выдан администратором как временный — до смены планировщик недоступен. */
  mustChangePassword: boolean;
}

export type ChangePasswordResult = { ok: true; session: AuthSession } | { ok: false; error: string };

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAuthSession(): Promise<AuthSession | null> {
  try {
    const response = await fetch("/api/auth/session", { credentials: "include" });
    if (!response.ok) return null;
    return await readJson<AuthSession>(response);
  } catch {
    return null;
  }
}

export async function loginWithPassword(
  role: AuthRole,
  password: string,
  username?: string
): Promise<AuthSession | null> {
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, username, password })
    });
    if (!response.ok) return null;
    return await readJson<AuthSession>(response);
  } catch {
    return null;
  }
}

export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<ChangePasswordResult> {
  try {
    const response = await fetch("/api/auth/change-password", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const body = await readJson<AuthSession & { error?: string }>(response);
    if (!response.ok || !body) return { ok: false, error: body?.error || "Не удалось сменить пароль" };
    return { ok: true, session: body };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}

export async function logoutSession(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  } catch {
    // Local logout still succeeds when the server cannot be reached.
  }
}
