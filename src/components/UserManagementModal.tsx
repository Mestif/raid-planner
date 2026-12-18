import { useEffect, useMemo, useState } from "react";
import { Copy, Dices, Eye, EyeOff, KeyRound, Plus, Trash2, UserCog, X } from "lucide-react";
import {
  createManagedUser,
  deleteManagedUser,
  fetchManagedUsers,
  resetManagedUserPassword,
  updateManagedUserRosterAccount,
  type ManagedUser
} from "../services/userAdminApi";
import { USERS_CHANGED_EVENT } from "../services/boardSync";
import { useModalEscape } from "../hooks/useModalEscape";

interface UserManagementModalProps {
  open: boolean;
  accounts: Array<{ id: string; nickname: string }>;
  onClose: () => void;
}

interface IssuedCredentials {
  username: string;
  password: string;
  kind: "created" | "reset";
}

interface PendingAction {
  type: "reset" | "delete";
  username: string;
  password: string;
}

const PASSWORD_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_-";

function randomIndex(length: number): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] % length;
}

function generatePassword(length = 18): string {
  return Array.from({ length }, () => PASSWORD_CHARACTERS[randomIndex(PASSWORD_CHARACTERS.length)]).join("");
}

export function UserManagementModal({ open, accounts, onClose }: UserManagementModalProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [rosterAccountId, setRosterAccountId] = useState<string | null>(null);
  const [password, setPassword] = useState(() => generatePassword());
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<IssuedCredentials | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);

  const claimedAccountIds = useMemo(
    () => new Set(users.map((user) => user.rosterAccountId).filter((id): id is string => Boolean(id))),
    [users]
  );
  const availableAccounts = useMemo(
    () => accounts
      .filter((account) => !claimedAccountIds.has(account.id))
      .sort((left, right) => left.nickname.localeCompare(right.nickname, "ru")),
    [accounts, claimedAccountIds]
  );

  useEffect(() => {
    if (!open) {
      setIssued(null);
      setPending(null);
      setError("");
      return;
    }
    setLoading(true);
    void fetchManagedUsers().then((result) => {
      setUsers(result);
      setLoading(false);
    });
  }, [open]);

  useEffect(() => {
    const onUsersChanged = (event: Event) => {
      if (open) {
        setUsers((event as CustomEvent<ManagedUser[]>).detail);
        setIssued(null);
      }
    };
    window.addEventListener(USERS_CHANGED_EVENT, onUsersChanged);
    return () => window.removeEventListener(USERS_CHANGED_EVENT, onUsersChanged);
  }, [open]);

  useModalEscape(open, onClose);

  if (!open) return null;

  const refresh = async () => setUsers(await fetchManagedUsers());
  const createUser = async () => {
    setError("");
    if (username.trim().length < 2) return setError("Укажите логин пользователя.");
    if (password.length < 12) return setError("Пароль должен содержать минимум 12 символов.");
    setBusy(true);
    const result = await createManagedUser(username.trim(), password, rosterAccountId);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setIssued({ username: username.trim(), password, kind: "created" });
    setUsername("");
    setRosterAccountId(null);
    setPassword(generatePassword());
    setShowPassword(false);
    await refresh();
  };

  const updateRosterAccount = async (managedUser: ManagedUser, nextAccountId: string | null) => {
    setError("");
    setBusy(true);
    const result = await updateManagedUserRosterAccount(managedUser.username, nextAccountId);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    await refresh();
  };

  const runPendingAction = async () => {
    if (!pending) return;
    setError("");
    setBusy(true);
    const result = pending.type === "delete"
      ? await deleteManagedUser(pending.username)
      : await resetManagedUserPassword(pending.username, pending.password);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (pending.type === "reset") {
      setIssued({ username: pending.username, password: pending.password, kind: "reset" });
    }
    setPending(null);
    await refresh();
  };

  const copyCredential = async (value: string) => {
    await navigator.clipboard?.writeText(value);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Управление пользователями">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <header className="flex items-center gap-3 border-b border-neutral-800 px-4 py-3">
          <span className="rounded-md bg-sky-500/10 p-2 text-sky-300"><UserCog size={18} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-gray-100">Пользователи и доступ</h2>
            <p className="mt-0.5 text-[11px] text-gray-500">{users.filter((user) => user.role === "user").length} участников · {users.filter((user) => user.role === "user" && user.mustChangePassword).length} с временным паролем · пароли хранятся только как scrypt-хеш</p>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={18} /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          <section className="border-b border-neutral-800 px-4 py-4">
            <h3 className="text-xs font-semibold text-gray-200">Выдать новый доступ</h3>
            <div className="mt-3 grid gap-2 md:grid-cols-[minmax(150px,0.8fr)_minmax(210px,1fr)_minmax(220px,1fr)_auto]">
              <label className="space-y-1 text-[10px] uppercase text-gray-500">
                Логин
                <input value={username} onChange={(event) => setUsername(event.target.value)} className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs normal-case text-gray-200 outline-none focus:border-sky-500" placeholder="Логин для входа" />
              </label>
              <label className="space-y-1 text-[10px] uppercase text-gray-500">
                Игрок в ростере
                <select
                  value={rosterAccountId ?? ""}
                  onChange={(event) => setRosterAccountId(event.target.value || null)}
                  className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs normal-case text-gray-200 outline-none focus:border-sky-500"
                >
                  <option value="">Создаст при первом входе</option>
                  {availableAccounts.map((account) => <option key={account.id} value={account.id}>{account.nickname}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] uppercase text-gray-500">
                Временный пароль
                <span className="flex rounded-md border border-neutral-700 bg-neutral-950 focus-within:border-sky-500">
                  <input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} className="min-w-0 flex-1 bg-transparent px-2.5 py-2 font-mono text-xs normal-case text-gray-200 outline-none" />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} className="p-2 text-gray-500 hover:text-gray-200" title={showPassword ? "Скрыть пароль" : "Показать пароль"}>{showPassword ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                  <button type="button" onClick={() => { setPassword(generatePassword()); setShowPassword(true); }} className="p-2 text-gray-500 hover:text-gray-200" title="Сгенерировать пароль"><Dices size={14} /></button>
                </span>
              </label>
              <button type="button" disabled={busy} onClick={() => void createUser()} className="mt-auto inline-flex h-[34px] items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"><Plus size={14} /> Создать</button>
            </div>
            <p className="mt-2 text-[10px] text-gray-600">Логин не зависит от ника. Пароль временный: при первом входе игрок обязан задать свой. Без привязки пользователь при первом входе создаст собственную запись ростера и первого персонажа.</p>
          </section>

          {issued && (
            <section className="border-b border-emerald-500/25 bg-emerald-500/5 px-4 py-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] uppercase text-emerald-400">{issued.kind === "created" ? "Доступ создан" : "Пароль сброшен"} · передайте игроку, при входе он задаст свой</div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-2 rounded-md border border-emerald-500/20 bg-neutral-950/60 px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[9px] uppercase text-gray-500">Логин</div>
                        <div className="truncate font-mono text-xs text-gray-100">{issued.username}</div>
                      </div>
                      <button type="button" onClick={() => void copyCredential(issued.username)} className="rounded p-1.5 text-emerald-300 hover:bg-emerald-500/10" title="Копировать только логин" aria-label="Копировать только логин"><Copy size={13} /></button>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 rounded-md border border-emerald-500/20 bg-neutral-950/60 px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[9px] uppercase text-gray-500">Пароль</div>
                        <div className="truncate font-mono text-xs text-gray-100">{issued.password}</div>
                      </div>
                      <button type="button" onClick={() => void copyCredential(issued.password)} className="rounded p-1.5 text-emerald-300 hover:bg-emerald-500/10" title="Копировать только пароль" aria-label="Копировать только пароль"><Copy size={13} /></button>
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => setIssued(null)} className="rounded-md p-2 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title="Скрыть выданные данные" aria-label="Скрыть выданные данные"><X size={14} /></button>
              </div>
            </section>
          )}

          <section>
            <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
              <h3 className="text-xs font-semibold text-gray-200">Текущие логины</h3>
              {loading && <span className="text-[10px] text-gray-500">Загрузка...</span>}
            </div>
            <div className="divide-y divide-neutral-800">
              {users.map((user) => (
                <div key={user.username}>
                  <div className="flex min-h-[54px] items-center gap-3 px-4 py-2">
                    <div className="min-w-0 flex-1"><div className="truncate text-xs font-medium text-gray-200">{user.username}</div><div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-gray-600">{user.role === "admin" ? "Системный администратор" : "Участник"}{user.role === "user" && (user.mustChangePassword
                      ? <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-px text-amber-300" title="Игрок ещё не вошёл и не сменил временный пароль">временный пароль</span>
                      : <span className="rounded border border-emerald-500/25 bg-emerald-500/5 px-1.5 py-px text-emerald-400/80" title="Игрок задал собственный пароль">свой пароль</span>)}</div></div>
                    {user.role === "user" ? (
                      <div className="flex min-w-0 items-center gap-2">
                        <select
                          value={user.rosterAccountId ?? ""}
                          disabled={busy}
                          onChange={(event) => void updateRosterAccount(user, event.target.value || null)}
                          className="w-[230px] rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-[11px] text-gray-300 outline-none focus:border-sky-500 disabled:opacity-50"
                          aria-label={`Игрок ростера для ${user.username}`}
                        >
                          <option value="">Не привязан</option>
                          {user.rosterAccountId && !accounts.some((account) => account.id === user.rosterAccountId) && (
                            <option value={user.rosterAccountId}>Удалённая запись</option>
                          )}
                          {accounts
                            .filter((account) => account.id === user.rosterAccountId || !claimedAccountIds.has(account.id))
                            .sort((left, right) => left.nickname.localeCompare(right.nickname, "ru"))
                            .map((account) => <option key={account.id} value={account.id}>{account.nickname}</option>)}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (issued?.username !== user.username) setIssued(null);
                            setPending({ type: "reset", username: user.username, password: "" });
                          }}
                          className="rounded-md border border-neutral-700 p-1.5 text-gray-400 hover:bg-neutral-800 hover:text-gray-100"
                          title="Управление паролем"
                          aria-label={`Управление паролем ${user.username}`}
                        >
                          <KeyRound size={14} />
                        </button>
                        <button type="button" onClick={() => setPending({ type: "delete", username: user.username, password: "" })} className="rounded-md border border-neutral-700 p-1.5 text-gray-500 hover:border-red-500/50 hover:bg-red-950/30 hover:text-red-300" title="Удалить пользователя" aria-label={`Удалить пользователя ${user.username}`}><Trash2 size={14} /></button>
                      </div>
                    ) : <span className="text-[10px] text-gray-600">Защищён</span>}
                  </div>
                  {pending?.username === user.username && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-neutral-800 bg-neutral-950/50 px-4 py-2.5 text-[11px]">
                      {pending.type === "delete" ? (
                        <span className="mr-auto text-red-300">Удалить доступ для {user.username}? Активная сессия завершится.</span>
                      ) : (
                        <>
                          <span className="text-amber-200">Временный пароль:</span>
                          <input
                            value={pending.password}
                            readOnly
                            placeholder="Нажмите кубик для генерации"
                            className="min-w-[230px] flex-1 rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 font-mono text-xs text-gray-200 outline-none placeholder:font-sans placeholder:text-gray-600"
                          />
                          <button type="button" onClick={() => setPending({ ...pending, password: generatePassword() })} className="rounded p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title="Сгенерировать новый пароль" aria-label={`Сгенерировать новый пароль ${user.username}`}><Dices size={14} /></button>
                          {!pending.password && <span className="w-full text-[10px] text-gray-600">Текущий пароль не хранится в открытом виде. Пока кубик не нажат, пароль не изменится. После выдачи игрок при входе задаст свой пароль.</span>}
                        </>
                      )}
                      <button type="button" onClick={() => setPending(null)} className="rounded-md border border-neutral-700 px-2.5 py-1.5 text-gray-400 hover:bg-neutral-800">Отмена</button>
                      <button type="button" disabled={busy || (pending.type === "reset" && pending.password.length < 12)} onClick={() => void runPendingAction()} className={`rounded-md px-2.5 py-1.5 font-medium text-white disabled:opacity-40 ${pending.type === "delete" ? "bg-red-700 hover:bg-red-600" : "bg-amber-600 hover:bg-amber-500"}`}>{pending.type === "delete" ? "Удалить" : "Выдать пароль"}</button>
                    </div>
                  )}
                </div>
              ))}
              {!loading && users.length === 0 && <div className="px-4 py-10 text-center text-xs text-gray-500">Пользователи не найдены.</div>}
            </div>
          </section>
        </div>

        {error && <div className="border-t border-red-500/25 bg-red-500/5 px-4 py-2.5 text-xs text-red-300">{error}</div>}
      </div>
    </div>
  );
}
