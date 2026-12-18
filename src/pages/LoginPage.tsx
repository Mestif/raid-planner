import { useState, type FormEvent } from "react";
import {
  Crown,
  Gem,
  KeyRound,
  LogIn,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  UserRound,
  UsersRound
} from "lucide-react";
import { useAuthStore, type AuthRole } from "../store/useAuthStore";

const PREVIEW_ROSTER = [
  ["Aelira", "Mage", "bg-[#3fc7eb]"],
  ["Korven", "Death Knight", "bg-[#c41e3a]"],
  ["Velis", "Warlock", "bg-[#8788ee]"],
  ["Theryn", "Druid", "bg-[#ff7c0a]"],
  ["Mirael", "Monk", "bg-[#00ff98]"]
] as const;

const PREVIEW_PLAYERS = [
  ["Aelira", "M1", "bg-[#3fc7eb]", "Танк"],
  ["Korven", "V1", "bg-[#c41e3a]", "Танк"],
  ["Velis", "Z1", "bg-[#8788ee]", "Боец"],
  ["Theryn", "D2", "bg-[#ff7c0a]", "Боец"],
  ["Mirael", "M2", "bg-[#00ff98]", "Боец"],
  ["Luneth", "V2", "bg-[#f48cba]", "Боец"]
] as const;

function PreviewTile({
  children,
  className = ""
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`overflow-hidden rounded-lg border border-amber-900/45 bg-[#101315]/90 shadow-[0_18px_45px_rgba(0,0,0,0.42)] backdrop-blur-sm ${className}`}>
      {children}
    </section>
  );
}

function BoardPreview() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#090b0d]" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_15%,rgba(139,92,246,0.35),transparent_55%),radial-gradient(ellipse_at_85%_70%,rgba(245,158,11,0.28),transparent_55%),linear-gradient(135deg,#0f1118,#090b0d)]" />
      <div className="absolute inset-0 bg-black/35" />

      <div className="absolute left-8 top-[210px] hidden w-[min(60vw,920px)] grid-cols-12 grid-rows-[220px_170px] gap-3 xl:grid 2xl:left-12">
        <PreviewTile className="col-span-4 row-span-2">
          <header className="flex h-12 items-center justify-between border-b border-neutral-800 px-4">
            <span className="flex items-center gap-2 text-[11px] font-semibold text-gray-200">
              <UsersRound size={14} className="text-amber-300" /> Ростер
            </span>
            <span className="text-[9px] text-gray-500">24 игрока</span>
          </header>
          <div className="px-3 py-3">
            <div className="mb-3 flex h-7 items-center rounded border border-neutral-800 bg-black/35 px-2 text-[9px] text-gray-600">
              Поиск игрока или персонажа
            </div>
            <div className="space-y-1.5">
              {PREVIEW_ROSTER.map(([name, className, color], index) => (
                <div key={name} className="flex h-11 items-center gap-2.5 rounded border border-neutral-800 bg-black/25 px-2.5">
                  <span className={`h-7 w-1 shrink-0 rounded-sm ${color}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-gray-200">{name}</span>
                    <span className="block text-[8px] text-gray-600">{className}</span>
                  </span>
                  <span className="ml-auto text-[8px] text-gray-600">{7 - index} перс.</span>
                </div>
              ))}
            </div>
          </div>
        </PreviewTile>

        <PreviewTile className="col-span-8">
          <header className="flex h-12 items-center border-b border-neutral-800 px-4">
            <span className="flex items-center gap-2 text-[11px] font-semibold text-gray-200">
              <Swords size={14} className="text-teal-300" /> Raid 1
            </span>
            <span className="ml-3 text-[9px] text-gray-600">22 персонажа · ilvl 289</span>
            <span className="ml-auto rounded border border-amber-700/50 bg-amber-950/35 px-2 py-1 text-[8px] font-semibold text-amber-200">
              Гир 4 · Мейны 4
            </span>
          </header>
          <div className="grid grid-cols-2 gap-1.5 p-3">
            {PREVIEW_PLAYERS.map(([name, priority, color, role]) => (
              <div key={name} className="relative flex h-11 items-center overflow-hidden rounded border border-neutral-700/80 bg-black/35 pl-3 pr-2.5">
                <span className={`absolute inset-y-0 left-0 w-1 ${color}`} />
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-neutral-800 text-gray-400">
                  <Swords size={12} />
                </span>
                <span className="ml-2 min-w-0">
                  <span className="block truncate text-[10px] font-semibold text-gray-200">{name}</span>
                  <span className="block text-[8px] text-gray-600">{role} · тир 0/5</span>
                </span>
                <span className="ml-auto rounded border border-amber-700/60 bg-amber-950/35 px-1.5 py-0.5 text-[8px] font-bold text-amber-200">
                  {priority}
                </span>
              </div>
            ))}
          </div>
        </PreviewTile>

        <PreviewTile className="col-span-4">
          <header className="flex h-10 items-center gap-2 border-b border-neutral-800 px-3">
            <Target size={13} className="text-fuchsia-300" />
            <span className="text-[10px] font-semibold text-gray-200">Цели лута</span>
            <span className="ml-auto text-[8px] text-gray-600">6 активных</span>
          </header>
          <div className="space-y-1.5 p-3">
            {[
              ["Voidglass Kris", "Тринкет", "5"],
              ["Crown of Ash", "Тир-комплект", "8"],
              ["Nightfall Sigil", "Оружие", "3"]
            ].map(([item, type, count], index) => (
              <div key={item} className="flex h-8 items-center gap-2 border-b border-neutral-800/80 text-[9px]">
                <span className={`flex h-6 w-6 items-center justify-center rounded border ${index === 0 ? "border-fuchsia-700 text-fuchsia-300" : index === 1 ? "border-amber-700 text-amber-300" : "border-sky-700 text-sky-300"}`}>
                  <Gem size={11} />
                </span>
                <span className="min-w-0 truncate text-gray-300">{item}</span>
                <span className="ml-auto text-[8px] text-gray-600">{type} · {count}</span>
              </div>
            ))}
          </div>
        </PreviewTile>

        <PreviewTile className="col-span-4">
          <header className="flex h-10 items-center gap-2 border-b border-neutral-800 px-3">
            <Sparkles size={13} className="text-amber-300" />
            <span className="text-[10px] font-semibold text-gray-200">Оптимизатор</span>
            <span className="ml-auto text-[8px] text-emerald-300">готово</span>
          </header>
          <div className="p-3">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="text-lg font-semibold text-white">7 рейдов</div>
                <div className="text-[8px] text-gray-600">режим P1–P3</div>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-md border border-emerald-800/80 bg-emerald-950/30 text-emerald-300">
                <ShieldCheck size={16} />
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[8px]">
              <span className="rounded border border-neutral-800 bg-black/25 px-2 py-1.5 text-gray-400">Тир: 28 целей</span>
              <span className="rounded border border-neutral-800 bg-black/25 px-2 py-1.5 text-gray-400">Тринки: 16</span>
              <span className="col-span-2 rounded border border-emerald-900/70 bg-emerald-950/20 px-2 py-1.5 text-emerald-300">Обязательные бафы распределены</span>
            </div>
          </div>
        </PreviewTile>
      </div>

      <div className="absolute inset-y-0 right-0 w-[36%] bg-[#090b0d]/95 max-lg:w-full max-lg:bg-[#090b0d]/88" />
    </div>
  );
}

export function LoginPage() {
  const [role, setRole] = useState<AuthRole>("admin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const login = useAuthStore((state) => state.login);

  const selectRole = (nextRole: AuthRole) => {
    setRole(nextRole);
    setError("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!password.trim()) {
      setError("Введите пароль");
      return;
    }
    if (role === "user" && !username.trim()) {
      setError("Введите ник");
      return;
    }
    setLoading(true);
    const ok = await login(role, password, role === "user" ? username.trim() : undefined);
    setLoading(false);
    if (!ok) {
      setError(role === "user" ? "Неверный ник или пароль" : "Неверный пароль");
      setPassword("");
    }
  };

  return (
    <div className="relative min-h-screen overflow-y-auto bg-[#090b0d] text-gray-100">
      <BoardPreview />

      <main className="relative z-10 mx-auto grid min-h-screen w-full max-w-[1800px] grid-cols-[minmax(0,1fr)_400px] items-center gap-12 px-8 py-10 max-lg:grid-cols-1 max-lg:justify-items-center max-lg:px-5">
        <section className="max-w-[760px] self-start pt-2 max-lg:self-auto max-lg:pt-0 max-lg:text-center">
          <div className="mb-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase text-amber-300">
            <Crown size={15} /> Midnight split planner
          </div>
          <h1 className="text-4xl font-bold leading-none text-white xl:text-5xl">
            WOW RAID PLANNER
          </h1>
          <p className="mt-3 max-w-[630px] text-sm leading-6 text-gray-300 max-lg:mx-auto">
            Рейд-планнер для сплитов.
          </p>
          <div className="mt-3 flex items-center gap-4 text-[11px] text-gray-400 max-lg:justify-center">
            <span className="inline-flex items-center gap-1.5"><UsersRound size={13} className="text-sky-300" /> Составы</span>
            <span className="h-3 w-px bg-neutral-700" />
            <span className="inline-flex items-center gap-1.5"><Gem size={13} className="text-fuchsia-300" /> Приоритеты</span>
            <span className="h-3 w-px bg-neutral-700" />
            <span className="inline-flex items-center gap-1.5"><ScrollText size={13} className="text-emerald-300" /> История</span>
          </div>
        </section>

        <section className="w-full overflow-hidden rounded-lg border border-amber-900/60 bg-[#111315]/95 shadow-[0_28px_80px_rgba(0,0,0,0.55)] backdrop-blur-sm">
          <div className="h-px bg-amber-500/70" />
          <div className="border-b border-neutral-800 px-7 py-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-md border border-amber-700/50 bg-amber-950/30 text-amber-300">
                <ShieldCheck size={18} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-white">Вход в доску</h2>
                <p className="mt-0.5 text-[11px] text-gray-500">Защищённое пространство вашей гильдии</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 px-7 py-6">
            <div>
              <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">Роль</span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-neutral-700 bg-neutral-950 p-1" role="group" aria-label="Роль">
                <button
                  type="button"
                  onClick={() => selectRole("admin")}
                  aria-pressed={role === "admin"}
                  className={`inline-flex h-9 items-center justify-center gap-2 rounded text-xs font-medium transition-colors ${role === "admin" ? "bg-neutral-700 text-white" : "text-gray-500 hover:bg-neutral-800 hover:text-gray-300"}`}
                >
                  <ShieldCheck size={14} /> Администратор
                </button>
                <button
                  type="button"
                  onClick={() => selectRole("user")}
                  aria-pressed={role === "user"}
                  className={`inline-flex h-9 items-center justify-center gap-2 rounded text-xs font-medium transition-colors ${role === "user" ? "bg-neutral-700 text-white" : "text-gray-500 hover:bg-neutral-800 hover:text-gray-300"}`}
                >
                  <UserRound size={14} /> Участник
                </button>
              </div>
            </div>

            {role === "user" && (
              <label className="block">
                <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">Пользователь</span>
                <span className="relative block">
                  <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
                  <input
                    type="text"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                    className="h-11 w-full rounded-md border border-neutral-700 bg-neutral-950 pl-10 pr-3 text-sm text-gray-100 outline-none transition-colors placeholder:text-gray-700 focus:border-amber-600"
                    placeholder="Ник пользователя"
                  />
                </span>
              </label>
            )}

            <label className="block">
              <span className="mb-2 block text-[10px] font-medium uppercase text-gray-500">Пароль</span>
              <span className="relative block">
                <KeyRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  className="h-11 w-full rounded-md border border-neutral-700 bg-neutral-950 pl-10 pr-3 text-sm text-gray-100 outline-none transition-colors placeholder:text-gray-700 focus:border-amber-600"
                  placeholder="Пароль"
                />
              </span>
            </label>

            <div className="min-h-4" aria-live="polite">
              {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-amber-500 px-3 text-sm font-semibold text-neutral-950 transition-colors hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60"
            >
              <LogIn size={16} /> {loading ? "Вход…" : "Войти"}
            </button>
          </form>

          <div className="flex items-center justify-center gap-2 border-t border-neutral-800 px-7 py-3 text-[10px] text-gray-600">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Данные составов синхронизируются в реальном времени
          </div>
        </section>
      </main>
    </div>
  );
}
