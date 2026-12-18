import { LogOut, ShieldAlert } from "lucide-react";
import { ChangePasswordForm } from "../components/ChangePasswordForm";
import { useAuthStore } from "../store/useAuthStore";

/** Экран после входа с временным паролем: планировщик откроется только после смены пароля. */
export function ChangePasswordPage() {
  const username = useAuthStore((state) => state.username);
  const logout = useAuthStore((state) => state.logout);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090b0d] px-4 py-10 text-gray-100">
      <section className="w-full max-w-[420px] overflow-hidden rounded-lg border border-amber-900/60 bg-[#111315] shadow-[0_28px_80px_rgba(0,0,0,0.55)]">
        <div className="h-px bg-amber-500/70" />
        <div className="border-b border-neutral-800 px-7 py-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-amber-700/50 bg-amber-950/30 text-amber-300">
              <ShieldAlert size={18} />
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-white">Придумайте свой пароль</h1>
              <p className="mt-0.5 truncate text-[11px] text-gray-500">
                {username ? `${username}, ` : ""}вы вошли с временным паролем от администратора
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs leading-5 text-gray-400">
            Новый пароль знаете только вы: администратор его не видит. Временный пароль после смены перестанет работать.
          </p>
        </div>
        <div className="px-7 py-6">
          <ChangePasswordForm forced />
        </div>
        <div className="flex justify-center border-t border-neutral-800 px-7 py-3">
          <button type="button" onClick={() => void logout()} className="inline-flex items-center gap-1.5 text-[11px] text-gray-500 hover:text-gray-200">
            <LogOut size={13} /> Выйти
          </button>
        </div>
      </section>
    </div>
  );
}
