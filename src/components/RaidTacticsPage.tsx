import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  CircleDot,
  Droplets,
  ExternalLink,
  Flame,
  HeartPulse,
  PlayCircle,
  Shield,
  Skull,
  Swords,
  Target,
  Timer,
  UsersRound,
  Wind
} from "lucide-react";
import {
  VENOMOUS_ABYSS_HEROIC_TACTICS,
  type EncounterDiagramKind,
  type RaidTactic,
  type TacticRole
} from "../data/raidTactics";

interface RaidTacticsPageProps {
  open: boolean;
  onClose: () => void;
}

const ROLE_OPTIONS: { id: "all" | TacticRole; label: string; icon: typeof Shield }[] = [
  { id: "all", label: "Весь рейд", icon: UsersRound },
  { id: "tank", label: "Танки", icon: Shield },
  { id: "healer", label: "Хилы", icon: HeartPulse },
  { id: "damage", label: "ДД", icon: Swords }
];

const ROLE_META: Record<TacticRole, { label: string; icon: typeof Shield; tone: string; numberTone: string }> = {
  tank: {
    label: "Танки",
    icon: Shield,
    tone: "border-sky-500/35 bg-sky-500/5 text-sky-100",
    numberTone: "border-sky-500/40 bg-sky-500/10 text-sky-200"
  },
  healer: {
    label: "Хилы",
    icon: HeartPulse,
    tone: "border-emerald-500/35 bg-emerald-500/5 text-emerald-100",
    numberTone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
  },
  damage: {
    label: "ДД",
    icon: Swords,
    tone: "border-rose-500/35 bg-rose-500/5 text-rose-100",
    numberTone: "border-rose-500/40 bg-rose-500/10 text-rose-200"
  }
};

function DiagramNode({
  children,
  className = "",
  tone = "neutral"
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "neutral" | "poison" | "blood" | "fire" | "boss" | "raid" | "warning";
}) {
  const tones = {
    neutral: "border-neutral-600 bg-neutral-900 text-gray-200",
    poison: "border-emerald-500/60 bg-emerald-950 text-emerald-100",
    blood: "border-rose-500/60 bg-rose-950 text-rose-100",
    fire: "border-orange-500/60 bg-orange-950 text-orange-100",
    boss: "border-fuchsia-500/60 bg-fuchsia-950 text-fuchsia-100",
    raid: "border-sky-500/60 bg-sky-950 text-sky-100",
    warning: "border-amber-500/60 bg-amber-950 text-amber-100"
  };
  return (
    <div className={`absolute z-10 flex min-h-9 items-center justify-center border px-2 text-center text-[11px] font-semibold leading-4 shadow-lg ${tones[tone]} ${className}`}>
      {children}
    </div>
  );
}

function DiagramLegend({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border border-neutral-700 bg-neutral-950/95 px-2 py-1.5 text-[10px] leading-4 text-gray-300">
      {children}
    </div>
  );
}

function EncounterDiagram({ kind }: { kind: EncounterDiagramKind }) {
  const shell = "relative h-[250px] min-w-0 overflow-hidden border border-neutral-700 bg-neutral-950";

  if (kind === "well") {
    return (
      <div className={shell} aria-label="Схема круглой арены Нек'зали">
        <div className="absolute inset-5 rounded-full border border-neutral-700 bg-neutral-900/60" />
        <DiagramNode tone="warning" className="left-1/2 top-1/2 size-20 -translate-x-1/2 -translate-y-1/2 rounded-full px-1">
          <span><Droplets size={15} className="mx-auto mb-1" />Колодец<br />не входить</span>
        </DiagramNode>
        <DiagramNode tone="poison" className="left-3 top-1/2 -translate-y-1/2">Адды</DiagramNode>
        <DiagramNode tone="poison" className="right-3 top-1/2 -translate-y-1/2">Адды</DiagramNode>
        <DiagramNode tone="poison" className="left-1/2 top-3 -translate-x-1/2">Адды</DiagramNode>
        <DiagramNode tone="raid" className="bottom-12 left-1/2 -translate-x-1/2">Рейд</DiagramNode>
        <ArrowRight className="absolute left-[23%] top-1/2 -translate-y-1/2 text-emerald-400" size={22} />
        <ArrowRight className="absolute right-[23%] top-1/2 -translate-y-1/2 rotate-180 text-emerald-400" size={22} />
        <ArrowRight className="absolute left-1/2 top-[25%] -translate-x-1/2 rotate-90 text-emerald-400" size={22} />
        <DiagramLegend><span>Щит пробить до центра</span><span>Лужи и диспелы — на внешний край</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "council") {
    return (
      <div className={shell} aria-label="Схема расположения трех боссов Потерявшихся исследователей">
        <div className="absolute inset-x-10 inset-y-5 border border-dashed border-neutral-700" />
        <DiagramNode tone="fire" className="left-[22%] top-[28%] -translate-x-1/2">Ику</DiagramNode>
        <DiagramNode tone="poison" className="left-[48%] top-[28%] -translate-x-1/2">Нама</DiagramNode>
        <DiagramNode tone="warning" className="right-[12%] top-[54%]">Геббо<br /><span className="font-normal">ходит сам</span></DiagramNode>
        <DiagramNode tone="raid" className="bottom-14 left-[35%] -translate-x-1/2">Основной кемп</DiagramNode>
        <div className="absolute left-[20%] top-[46%] h-px w-[30%] border-t border-dashed border-sky-400/70" />
        <div className="absolute right-[24%] top-[42%] text-[10px] text-amber-300">не сводить всех троих</div>
        <DiagramLegend><span>2 цели вместе</span><span>3-я отдельно</span><span>Рыба: ~0:55 · 3:00 · 5:00</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "split") {
    return (
      <div className={shell} aria-label="Схема разделения рейда на Погребенных стражах">
        <div className="absolute inset-y-4 left-1/2 border-l border-dashed border-neutral-600" />
        <DiagramNode tone="poison" className="left-[24%] top-8 -translate-x-1/2">Зеленый голем</DiagramNode>
        <DiagramNode tone="blood" className="right-[24%] top-8 translate-x-1/2">Красный голем</DiagramNode>
        <DiagramNode tone="raid" className="left-[24%] top-[48%] -translate-x-1/2">Группа A</DiagramNode>
        <DiagramNode tone="raid" className="right-[24%] top-[48%] translate-x-1/2">Группа B</DiagramNode>
        <div className="absolute left-1/2 top-[34%] -translate-x-1/2 border border-amber-500/40 bg-amber-950/70 px-2 py-1 text-[10px] text-amber-200">дальше 40 м</div>
        <div className="absolute bottom-14 left-1/2 flex -translate-x-1/2 items-center gap-1 text-[10px] text-gray-300">
          <span className="border border-emerald-500/50 px-2 py-1">1</span><span>+</span><span className="border border-emerald-500/50 px-2 py-1">3</span>
          <span className="mx-2 text-gray-600">или</span>
          <span className="border border-emerald-500/50 px-2 py-1">2</span><span>+</span><span className="border border-emerald-500/50 px-2 py-1">2</span>
        </div>
        <DiagramLegend><span>На 100 энергии — центр</span><span>После переходки танки меняют боссов</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "wind") {
    return (
      <div className={shell} aria-label="Схема тоннелей и ветров Ссзорака">
        <div className="absolute left-1/2 top-1/2 size-32 -translate-x-1/2 -translate-y-1/2 rounded-full border border-neutral-700 bg-neutral-900/70" />
        <DiagramNode tone="boss" className="left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">Ссзорак</DiagramNode>
        <DiagramNode tone="neutral" className="left-[14%] top-3">Тоннель · 1</DiagramNode>
        <DiagramNode tone="neutral" className="right-[14%] top-3">Тоннель · 2</DiagramNode>
        <DiagramNode tone="neutral" className="left-3 top-[48%] -translate-y-1/2">Тоннель</DiagramNode>
        <DiagramNode tone="neutral" className="right-3 top-[48%] -translate-y-1/2">Тоннель · 3</DiagramNode>
        <DiagramNode tone="neutral" className="bottom-12 left-[14%]">Тоннель</DiagramNode>
        <DiagramNode tone="neutral" className="bottom-12 right-[14%]">Тоннель</DiagramNode>
        <Wind className="absolute left-[26%] top-[28%] rotate-45 text-sky-300" size={24} />
        <Wind className="absolute right-[26%] top-[29%] -rotate-45 text-sky-300" size={24} />
        <CircleDot className="absolute bottom-[28%] left-[37%] text-emerald-300" size={18} />
        <CircleDot className="absolute bottom-[28%] right-[37%] text-emerald-300" size={18} />
        <DiagramLegend><span>Сферы 1 → 2 → 3 задают порядок</span><span className="text-emerald-300">● блобы ставятся против ветра</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "fountains") {
    return (
      <div className={shell} aria-label="Схема трех фонтанов Вашника">
        <DiagramNode tone="blood" className="left-1/2 top-3 -translate-x-1/2"><Droplets size={13} className="mr-1" />Кровь</DiagramNode>
        <DiagramNode tone="neutral" className="bottom-12 left-[10%]"><CircleDot size={13} className="mr-1" />Тьма</DiagramNode>
        <DiagramNode tone="fire" className="bottom-12 right-[10%]"><Flame size={13} className="mr-1" />Огонь</DiagramNode>
        <div className="absolute left-1/2 top-[48%] flex size-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-950 text-center text-[10px] font-semibold text-emerald-100">
          Бассейн яда<br />капли не пускать
        </div>
        <DiagramNode tone="boss" className="left-[31%] top-[38%]">Вашник</DiagramNode>
        <ArrowRight className="absolute left-[41%] top-[31%] -rotate-12 text-amber-300" size={22} />
        <ArrowRight className="absolute right-[35%] top-[48%] rotate-45 text-amber-300" size={22} />
        <DiagramLegend><span>Активны 2 ближайших фонтана</span><span>После каста — перевод по кругу</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "fangs") {
    return (
      <div className={shell} aria-label="Схема треугольной платформы Двух Клыков">
        <div className="absolute inset-x-[14%] inset-y-4 [clip-path:polygon(50%_0,100%_100%,0_100%)] border border-neutral-700 bg-neutral-900/70" />
        <DiagramNode tone="poison" className="left-[36%] top-7 -translate-x-1/2">Вексул</DiagramNode>
        <DiagramNode tone="blood" className="right-[36%] top-7 translate-x-1/2">Итраз</DiagramNode>
        <DiagramNode tone="raid" className="bottom-14 left-1/2 -translate-x-1/2">Рейд</DiagramNode>
        <div className="absolute left-[18%] top-[48%] text-[10px] text-emerald-300">комки: по 1</div>
        <div className="absolute right-[16%] top-[48%] text-[10px] text-rose-300">лужи: на край</div>
        <div className="absolute left-1/2 top-[43%] -translate-x-1/2 border border-amber-500/40 bg-amber-950/70 px-2 py-1 text-[10px] text-amber-100">9-й стак = смерть</div>
        <DiagramLegend><span>Пожирание: 3 разные группы</span><span>100 энергии — переход на другую сторону</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "eggs") {
    return (
      <div className={shell} aria-label="Схема платформ и яиц Ула'тек">
        <div className="absolute inset-y-5 left-[7%] w-[39%] border border-neutral-700 bg-neutral-900/70" />
        <div className="absolute inset-y-5 right-[7%] w-[39%] border border-neutral-700 bg-neutral-900/70" />
        <DiagramNode tone="boss" className="left-[26%] top-8 -translate-x-1/2">Ула'тек</DiagramNode>
        <DiagramNode tone="warning" className="right-[26%] top-8 translate-x-1/2">Хвост</DiagramNode>
        <DiagramNode tone="raid" className="left-[25%] top-[48%] -translate-x-1/2">Группа A</DiagramNode>
        <DiagramNode tone="raid" className="right-[25%] top-[48%] translate-x-1/2">Группа B</DiagramNode>
        <div className="absolute bottom-[29%] left-[16%] flex gap-1 text-emerald-300"><CircleDot size={15} /><CircleDot size={15} /><CircleDot size={15} /></div>
        <div className="absolute bottom-[29%] right-[16%] flex gap-1 text-emerald-300"><CircleDot size={15} /><CircleDot size={15} /><CircleDot size={15} /></div>
        <div className="absolute left-1/2 top-[37%] -translate-x-1/2 border border-emerald-500/40 bg-emerald-950/80 px-2 py-1 text-[10px] text-emerald-100">яйца → Spectral Coils</div>
        <DiagramLegend><span>Один танк на каждой цели</span><span>Фаза 2: две стороны → яйца в котел</span></DiagramLegend>
      </div>
    );
  }

  if (kind === "grotto") {
    return (
      <div className={shell} aria-label="Схема арены Нимриссы">
        <div className="absolute inset-5 rounded-full border border-sky-800 bg-sky-950/35" />
        <DiagramNode tone="boss" className="left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2">Нимрисса</DiagramNode>
        <DiagramNode tone="raid" className="right-[12%] top-[54%]">Рейд</DiagramNode>
        <div className="absolute left-[14%] top-[30%] flex gap-1 text-sky-300"><CircleDot size={15} /><CircleDot size={15} /><CircleDot size={15} /></div>
        <span className="absolute left-[12%] top-[42%] text-[10px] text-sky-200">сферы компактно</span>
        <DiagramNode tone="neutral" className="right-[9%] top-[25%]">Мурлоки</DiagramNode>
        <ArrowRight className="absolute right-[29%] top-[31%] rotate-[150deg] text-rose-300" size={23} />
        <div className="absolute left-1/2 top-[68%] -translate-x-1/2 rounded-full border border-sky-400/50 bg-sky-950 px-3 py-2 text-center text-[10px] font-semibold text-sky-100">Alluring Bubble<br /><span className="font-normal">аддов не пускать</span></div>
        <DiagramLegend><span>Frost Orb собирать по очереди</span><span>В водоворотах искать пустой сектор</span></DiagramLegend>
      </div>
    );
  }

  return (
    <div className={shell} aria-label="Схема фаз Спирального алтаря">
      <DiagramNode tone="fire" className="left-[23%] top-[24%] -translate-x-1/2">Зул'джан</DiagramNode>
      <DiagramNode tone="boss" className="right-[23%] top-[24%] translate-x-1/2">Малакрасс</DiagramNode>
      <DiagramNode tone="raid" className="left-1/2 top-[48%] -translate-x-1/2">Общая метка</DiagramNode>
      <ArrowRight className="absolute left-[31%] top-[34%] rotate-[24deg] text-emerald-300" size={21} />
      <span className="absolute left-[17%] top-[48%] text-[10px] text-emerald-300">сферы</span>
      <ArrowRight className="absolute right-[31%] top-[34%] rotate-[156deg] text-sky-300" size={21} />
      <span className="absolute right-[17%] top-[48%] text-[10px] text-sky-300">духи</span>
      <div className="absolute bottom-14 left-1/2 flex -translate-x-1/2 items-center text-[10px] text-gray-300">
        <span className="border border-orange-500/40 bg-orange-950 px-2 py-1">Зул'джан</span>
        <ChevronRight size={14} className="text-gray-600" />
        <span className="border border-fuchsia-500/40 bg-fuchsia-950 px-2 py-1">Малакрасс</span>
        <ChevronRight size={14} className="text-gray-600" />
        <span className="border border-amber-500/40 bg-amber-950 px-2 py-1">35 сек</span>
        <ChevronRight size={14} className="text-gray-600" />
        <span className="border border-rose-500/40 bg-rose-950 px-2 py-1">Оба</span>
      </div>
      <DiagramLegend><span>Все сводится на общую метку под танковский клив</span><span>Финал: убить одновременно</span></DiagramLegend>
    </div>
  );
}

function SectionHeading({ icon: Icon, title, meta }: { icon: typeof Shield; title: string; meta?: string }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <Icon size={15} className="text-amber-300" />
      <h3 className="text-sm font-semibold uppercase text-gray-200">{title}</h3>
      {meta && <span className="ml-auto text-[11px] text-gray-500">{meta}</span>}
    </div>
  );
}

function RoleBrief({ role, actions }: { role: TacticRole; actions: string[] }) {
  const meta = ROLE_META[role];
  const Icon = meta.icon;
  return (
    <section className={`border p-3 ${meta.tone}`}>
      <div className="mb-3 flex items-center gap-2 border-b border-current/15 pb-2">
        <Icon size={16} />
        <h4 className="text-sm font-semibold uppercase">{meta.label}</h4>
      </div>
      <ol className="space-y-2.5">
        {actions.map((action, index) => (
          <li key={action} className="flex items-start gap-2.5 text-[13px] leading-5 text-gray-200">
            <span className={`flex size-5 shrink-0 items-center justify-center border text-[10px] font-semibold ${meta.numberTone}`}>{index + 1}</span>
            <span>{action}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function BossNavigationItem({ tactic, active, onSelect }: { tactic: RaidTactic; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      title={tactic.name}
      aria-current={active ? "page" : undefined}
      className={`group flex w-full min-w-[220px] items-center gap-2.5 border-l-2 px-2 py-2 text-left transition-colors lg:min-w-0 ${
        active
          ? "border-l-amber-400 bg-neutral-800 text-gray-50"
          : "border-l-transparent text-gray-400 hover:bg-neutral-800/70 hover:text-gray-100"
      }`}
    >
      <span className="relative h-11 w-[60px] shrink-0 overflow-hidden border border-neutral-700 bg-neutral-950">
        <span aria-hidden className="block size-full bg-[linear-gradient(135deg,#3b2a12,#14161c_60%,#1e1630)]" />
        <span className="absolute left-0 top-0 flex size-4 items-center justify-center bg-black/85 text-[9px] font-semibold text-amber-200">{tactic.order}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-semibold">{tactic.name}</span>
        <span className="mt-1 flex items-center gap-1 text-[10px] text-gray-500"><Timer size={11} /> {tactic.videoDuration ?? "Wowhead · live"}</span>
      </span>
      <ChevronRight size={13} className={active ? "text-amber-300" : "text-gray-700 group-hover:text-gray-500"} />
    </button>
  );
}

export function RaidTacticsPage({ open, onClose }: RaidTacticsPageProps) {
  const [selectedId, setSelectedId] = useState(VENOMOUS_ABYSS_HEROIC_TACTICS[0].id);
  const [roleFilter, setRoleFilter] = useState<"all" | TacticRole>("all");
  const contentRef = useRef<HTMLDivElement>(null);
  const selected = useMemo(
    () => VENOMOUS_ABYSS_HEROIC_TACTICS.find((tactic) => tactic.id === selectedId) ?? VENOMOUS_ABYSS_HEROIC_TACTICS[0],
    [selectedId]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[110] flex flex-col bg-neutral-950 text-gray-100">
      <header className="flex h-[58px] shrink-0 items-center gap-3 border-b border-neutral-700 bg-neutral-900 px-3 sm:px-4">
        <button type="button" onClick={onClose} className="ui-icon-button" title="Вернуться к доскам" aria-label="Вернуться к доскам">
          <ArrowLeft size={17} />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BookOpen size={16} className="shrink-0 text-amber-300" />
            <h1 className="truncate text-base font-semibold text-gray-50">Тактики S2 · Heroic</h1>
            <span className="hidden border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 sm:inline">HEROIC</span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-gray-500">Короткий брифинг по ролям · видео-гайды + Wowhead live</p>
        </div>
        <div className="ml-auto hidden items-center gap-2 text-[11px] text-gray-500 md:flex">
          <span>8 боссов рейда + логово</span>
          <span className="h-4 border-l border-neutral-700" />
          <span className="inline-flex items-center gap-1 text-emerald-300"><BookOpen size={12} /> Wowhead · live 12.1</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="flex shrink-0 flex-col border-b border-neutral-700 bg-neutral-900/80 lg:w-[270px] lg:border-b-0 lg:border-r">
          <div className="hidden border-b border-neutral-700 px-3 py-3 lg:block">
            <p className="text-[11px] font-semibold uppercase text-gray-300">Боссы рейда</p>
            <p className="mt-1 text-[10px] leading-4 text-gray-500">Выберите босса для брифинга перед пуллом.</p>
          </div>
          <nav className="scrollbar-thin flex min-h-0 gap-px overflow-x-auto p-1.5 lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto" aria-label="Heroic-боссы второго сезона">
            {VENOMOUS_ABYSS_HEROIC_TACTICS.map((tactic, index) => (
              <div key={tactic.id}>
                {(index === 0 || VENOMOUS_ABYSS_HEROIC_TACTICS[index - 1].raid !== tactic.raid) && (
                  <p className="px-2 pb-1 pt-2 text-[9px] font-semibold uppercase text-amber-300/80 lg:border-t lg:border-neutral-800">{tactic.raid}</p>
                )}
                <BossNavigationItem tactic={tactic} active={tactic.id === selected.id} onSelect={() => setSelectedId(tactic.id)} />
              </div>
            ))}
          </nav>
          <div className="hidden border-t border-neutral-700 p-3 text-[10px] leading-4 text-gray-500 lg:block">
            Механики Heroic сверены с live-страницами Wowhead 18–20 августа 2026 года.
          </div>
        </aside>

        <main ref={contentRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-neutral-950">
          <div className="mx-auto w-full max-w-[1480px] px-3 py-3 sm:px-5 sm:py-4">
            <section className="grid overflow-hidden border border-neutral-700 bg-neutral-900 md:grid-cols-[300px_minmax(0,1fr)]">
              <a href={selected.videoUrl ?? selected.wowheadUrl} target="_blank" rel="noreferrer" className="group relative block min-h-[190px] overflow-hidden border-b border-neutral-700 bg-black md:border-b-0 md:border-r" title={selected.videoUrl ? `Смотреть тактику: ${selected.name}` : `Открыть тактику на Wowhead: ${selected.name}`}>
                <span aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_30%,rgba(245,158,11,0.25),transparent_60%),linear-gradient(135deg,#1a1d26,#0b0c10)]" />
                <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                  <span className="flex size-12 items-center justify-center rounded-full border border-white/50 bg-black/70 text-white">{selected.videoUrl ? <PlayCircle size={25} /> : <BookOpen size={23} />}</span>
                </span>
                <span className="absolute bottom-2 right-2 border border-neutral-600 bg-black/85 px-2 py-1 text-[10px] text-gray-200">{selected.videoDuration ?? "WOWHEAD"}</span>
              </a>
              <div className="flex min-w-0 flex-col justify-center p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase text-gray-500">
                  <span>{selected.raid} · босс {selected.order}</span><span className="text-neutral-700">·</span><span>{selected.difficulty}</span><span className="text-neutral-700">·</span><span>LIVE 12.1</span>
                </div>
                <h2 className="mt-2 text-2xl font-semibold text-gray-50">{selected.name}</h2>
                <p className="mt-1 text-[11px] text-gray-500">{selected.englishName}</p>
                <p className="mt-3 max-w-[880px] text-sm leading-6 text-gray-200">{selected.summary}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {selected.videoUrl && (
                    <a href={selected.videoUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-3 text-[11px] font-medium text-red-100 hover:bg-red-500/20">
                      <PlayCircle size={14} /> Gnev Anarchy · RU · {selected.videoDuration} <ExternalLink size={11} />
                    </a>
                  )}
                  {selected.additionalVideos?.map((video) => (
                    <a key={video.url} href={video.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 border border-sky-500/40 bg-sky-500/10 px-3 text-[11px] font-medium text-sky-100 hover:bg-sky-500/20" title={video.label}>
                      <PlayCircle size={14} /> {video.channel} · {video.language} · {video.duration} <ExternalLink size={11} />
                    </a>
                  ))}
                  <a href={selected.wowheadUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 border border-amber-500/35 bg-amber-500/10 px-3 text-[10px] text-amber-100 hover:bg-amber-500/20">
                    <BookOpen size={12} /> Wowhead live · обновлен {selected.wowheadUpdatedAt} <ExternalLink size={11} />
                  </a>
                  {selected.additionalVideos && selected.additionalVideos.length > 0 && (
                    <span className="inline-flex h-8 items-center gap-1.5 border border-emerald-500/30 bg-emerald-500/5 px-3 text-[10px] text-emerald-200"><BookOpen size={12} /> Сверено по {selected.additionalVideos.length + 1} гайдам</span>
                  )}
                </div>
              </div>
            </section>

            <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
              <section>
                <SectionHeading icon={Target} title="План на 30 секунд" />
                <ol className="border border-neutral-700 bg-neutral-900">
                  {selected.quickPlan.map((item, index) => (
                    <li key={item} className="flex gap-3 border-b border-neutral-700 px-3 py-3 last:border-b-0">
                      <span className="flex size-6 shrink-0 items-center justify-center border border-amber-500/40 bg-amber-500/10 text-[10px] font-semibold text-amber-200">{index + 1}</span>
                      <span className="text-[13px] leading-5 text-gray-200">{item}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section>
                <SectionHeading icon={CircleDot} title="Схема арены" meta="условная инфографика" />
                <EncounterDiagram kind={selected.diagram} />
              </section>
            </div>

            <section className="mt-5">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <SectionHeading icon={UsersRound} title="Что делать по ролям" />
                <div className="ml-auto flex h-8 overflow-hidden border border-neutral-700 bg-neutral-900" role="tablist" aria-label="Фильтр по роли">
                  {ROLE_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const active = roleFilter === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setRoleFilter(option.id)}
                        className={`inline-flex items-center gap-1.5 border-r border-neutral-700 px-2.5 text-[11px] last:border-r-0 ${active ? "bg-neutral-700 text-white" : "text-gray-500 hover:bg-neutral-800 hover:text-gray-200"}`}
                      >
                        <Icon size={12} /> <span className="hidden sm:inline">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className={`grid gap-3 ${roleFilter === "all" ? "lg:grid-cols-3" : "max-w-[860px]"}`}>
                {(["tank", "healer", "damage"] as TacticRole[])
                  .filter((role) => roleFilter === "all" || roleFilter === role)
                  .map((role) => <RoleBrief key={role} role={role} actions={selected.roles[role]} />)}
              </div>
            </section>

            <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.65fr)]">
              <section>
                <SectionHeading icon={Timer} title="Ход боя" />
                <div className="border border-neutral-700 bg-neutral-900">
                  {selected.phases.map((phase, index) => (
                    <div key={`${phase.label}:${phase.timing}`} className="grid gap-2 border-b border-neutral-700 px-3 py-3 last:border-b-0 sm:grid-cols-[36px_130px_minmax(0,1fr)]">
                      <span className="flex size-7 items-center justify-center border border-neutral-600 bg-neutral-950 text-[10px] font-semibold text-gray-300">{index + 1}</span>
                      <div>
                        <p className="text-[13px] font-semibold text-gray-100">{phase.label}</p>
                        <p className="mt-1 text-[11px] text-amber-300">{phase.timing}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] leading-5 text-gray-200">{phase.summary}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {phase.actions.map((action) => <span key={action} className="border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-gray-300">{action}</span>)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <SectionHeading icon={Skull} title="Что вызывает вайп" />
                <div className="border border-red-500/30 bg-red-950/25 p-3">
                  <ul className="space-y-3">
                    {selected.wipeReasons.map((reason) => (
                      <li key={reason} className="flex items-start gap-2.5 text-[13px] leading-5 text-red-100/90">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-400" />
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4">
                  <SectionHeading icon={BookOpen} title="Назначить до пулла" />
                  <ul className="border border-neutral-700 bg-neutral-900">
                    {selected.assignments.map((assignment) => (
                      <li key={assignment} className="flex gap-2.5 border-b border-neutral-700 px-3 py-2.5 text-[12px] leading-5 text-gray-300 last:border-b-0">
                        <span className="mt-1 size-1.5 shrink-0 bg-amber-400" />
                        <span>{assignment}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>

            <footer className="mt-6 flex flex-wrap items-center gap-3 border-t border-neutral-800 py-4 text-[10px] leading-4 text-gray-500">
              <span>Конспект сокращен для быстрого рейдового брифинга и сверен с live-механиками Wowhead для Heroic.</span>
              <a href={selected.wowheadUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-gray-400 hover:text-amber-200">
                Полная тактика босса на Wowhead <ExternalLink size={10} />
              </a>
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
}
