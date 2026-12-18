import { useState, type FormEvent } from "react";
import { Check, Eye, EyeOff, KeyRound, LockKeyhole } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";

const MIN_LENGTH = 12;
const MAX_LENGTH = 128;

interface ChangePasswordFormProps {
  /** Обязательная смена временного пароля: другая подпись поля и кнопки. */
  forced?: boolean;
  onDone?: () => void;
}

export function ChangePasswordForm({ forced = false, onDone }: ChangePasswordFormProps) {
  const changePassword = useAuthStore((state) => state.changePassword);
  const username = useAuthStore((state) => state.username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const lengthOk = newPassword.length >= MIN_LENGTH && newPassword.length <= MAX_LENGTH;
  const matches = newPassword.length > 0 && newPassword === confirmPassword;
  const differs = newPassword.length > 0 && newPassword !== currentPassword;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!currentPassword) return setError(forced ? "Введите временный пароль" : "Введите текущий пароль");
    if (!lengthOk) return setError(`Новый пароль: от ${MIN_LENGTH} до ${MAX_LENGTH} символов`);
    if (!differs) return setError("Новый пароль должен отличаться от текущего");
    if (!matches) return setError("Пароли не совпадают");
    setLoading(true);
    const result = await changePassword(currentPassword, newPassword);
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    onDone?.();
  };

  const inputType = showPasswords ? "text" : "password";
  const inputClass = "h-11 w-full rounded-md border border-neutral-700 bg-neutral-950 pl-10 pr-3 text-sm text-gray-100 outline-none transition-colors placeholder:text-gray-700 focus:border-amber-600";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Скрытое поле логина помогает менеджерам паролей сохранить новый пароль к нужной записи. */}
      <input type="text" name="username" autoComplete="username" value={username ?? "admin"} readOnly hidden />

      <label className="block">
        <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">
          {forced ? "Временный пароль" : "Текущий пароль"}
        </span>
        <span className="relative block">
          <KeyRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
          <input type={inputType} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" className={inputClass} placeholder={forced ? "Пароль, выданный администратором" : "Текущий пароль"} />
        </span>
      </label>

      <label className="block">
        <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">Новый пароль</span>
        <span className="relative block">
          <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
          <input type={inputType} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" maxLength={MAX_LENGTH} className={inputClass} placeholder={`Не короче ${MIN_LENGTH} символов`} />
        </span>
      </label>

      <label className="block">
        <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">Повторите новый пароль</span>
        <span className="relative block">
          <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
          <input type={inputType} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" maxLength={MAX_LENGTH} className={inputClass} placeholder="Ещё раз" />
        </span>
      </label>

      <div className="flex items-start justify-between gap-3">
        <ul className="space-y-1 text-[11px]">
          <Requirement ok={lengthOk}>{MIN_LENGTH}+ символов; удобно взять фразу из нескольких слов</Requirement>
          <Requirement ok={differs}>Отличается от {forced ? "временного" : "текущего"}</Requirement>
          <Requirement ok={matches}>Пароли совпадают</Requirement>
        </ul>
        <button type="button" onClick={() => setShowPasswords((value) => !value)} className="shrink-0 rounded p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title={showPasswords ? "Скрыть пароли" : "Показать пароли"} aria-label={showPasswords ? "Скрыть пароли" : "Показать пароли"}>
          {showPasswords ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>

      <div className="min-h-4" aria-live="polite">
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      </div>

      <button type="submit" disabled={loading} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-amber-500 px-3 text-sm font-semibold text-neutral-950 transition-colors hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60">
        <Check size={16} /> {loading ? "Сохранение…" : forced ? "Сохранить и войти" : "Сменить пароль"}
      </button>
    </form>
  );
}

function Requirement({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-1.5 ${ok ? "text-emerald-400" : "text-gray-500"}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-emerald-400" : "bg-neutral-600"}`} />
      {children}
    </li>
  );
}
