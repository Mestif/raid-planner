export interface ManagedUser {
  username: string;
  role: "admin" | "user";
  rosterAccountId: string | null;
  mustChangePassword?: boolean;
}

export type UserMutationResult =
  | { ok: true; user?: ManagedUser }
  | { ok: false; error: string };

async function readError(response: Response): Promise<string> {
  try {
    const data = await response.json() as { error?: string };
    return data.error || "Не удалось выполнить действие";
  } catch {
    return "Не удалось выполнить действие";
  }
}

export async function fetchManagedUsers(): Promise<ManagedUser[]> {
  try {
    const response = await fetch("/api/admin/users", { credentials: "include" });
    if (!response.ok) return [];
    const data = await response.json() as { users?: ManagedUser[] };
    return Array.isArray(data.users) ? data.users : [];
  } catch {
    return [];
  }
}

export async function createManagedUser(
  username: string,
  password: string,
  rosterAccountId: string | null
): Promise<UserMutationResult> {
  try {
    const response = await fetch("/api/admin/users", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, rosterAccountId })
    });
    if (!response.ok) return { ok: false, error: await readError(response) };
    const data = await response.json() as { user?: ManagedUser };
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}

export async function updateManagedUserRosterAccount(
  username: string,
  rosterAccountId: string | null
): Promise<UserMutationResult> {
  try {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(username)}/roster-account`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rosterAccountId })
    });
    if (!response.ok) return { ok: false, error: await readError(response) };
    const data = await response.json() as { user?: ManagedUser };
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}

export async function resetManagedUserPassword(username: string, password: string): Promise<UserMutationResult> {
  try {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(username)}/password`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
    if (!response.ok) return { ok: false, error: await readError(response) };
    const data = await response.json() as { user?: ManagedUser };
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}

export async function deleteManagedUser(username: string): Promise<UserMutationResult> {
  try {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(username)}`, {
      method: "DELETE",
      credentials: "include"
    });
    if (!response.ok) return { ok: false, error: await readError(response) };
    return { ok: true };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}
