import Image from "next/image";
import { CircleHelp } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export const announcementSteps = [
  { value: "details", label: "Об игре", title: "Расскажи об игре", tip: "Афиша открыта всем. Оставь загадки и ответы для игровой комнаты." },
  { value: "schedule", label: "Старт", title: "Назначь старт и сбор", tip: "Напиши, где именно экипажи встречаются перед игрой." },
  { value: "options", label: "Условия", title: "Настрой участие", tip: "Начни с размера экипажа. Зачёт включай, если игра должна учитываться в рейтинге." },
  { value: "intro", label: "Вступление", title: "Открой историю", tip: "Вступление увидят участники после старта. Можно добавить фото, аудио или видео." },
  { value: "card", label: "Карточка", title: "Проверь афишу", tip: "Посмотри, понятно ли из карточки, о чём игра и когда она начинается." },
] as const;

export type AnnouncementStep = (typeof announcementSteps)[number]["value"];

export const stageSteps = [
  { value: "task", label: "Задание", title: "Что делать на этапе", tip: "Игроки увидят это задание после открытия точки." },
  { value: "point", label: "Точка и загадка", compact: "Точка", title: "Куда ехать", tip: "Без загадки точка открыта сразу. С загадкой можно принять несколько вариантов ответа." },
  { value: "codes", label: "Коды", title: "Какие коды искать", tip: "Можно добавить коды вручную или сгенерировать сразу несколько по классам." },
  { value: "completion", label: "Сдача", title: "Как закончить этап", tip: "Порог определяет, сколько основных кодов нужно набрать. Для сложной точки можно включить сливы или сдачу по таймеру." },
  { value: "hint", label: "Подсказка", title: "Когда помочь экипажу", tip: "Подсказка может открыться во время загадки или уже на поиске кодов." },
] as const;

export type StageTab = (typeof stageSteps)[number]["value"];
type ShumPose = "curious" | "focused" | "success" | "waiting" | "holiday";

const guides: Record<AnnouncementStep | StageTab | "route" | "run" | "finish", { pose: ShumPose; after?: boolean }> = {
  details: { pose: "curious" }, schedule: { pose: "focused", after: true }, options: { pose: "waiting", after: true },
  intro: { pose: "curious" }, card: { pose: "success", after: true }, route: { pose: "focused" }, run: { pose: "focused" },
  task: { pose: "curious" }, point: { pose: "focused" }, codes: { pose: "curious", after: true },
  completion: { pose: "waiting", after: true }, hint: { pose: "success" }, finish: { pose: "success" },
};

export function FlowSteps<T extends string>({ label, steps, active, onChange }: {
  label: string;
  steps: readonly { value: T; label: string; compact?: string }[];
  active: T;
  onChange: (value: T) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    function measure() {
      const current = root?.querySelector<HTMLButtonElement>("[aria-current]");
      if (!current) return;
      root?.style.setProperty("--flow-offset", `${current.offsetLeft}px`);
      root?.style.setProperty("--flow-width", `${current.offsetWidth}px`);
      if (root && current.offsetLeft + current.offsetWidth > root.scrollLeft + root.clientWidth) {
        root.scrollLeft = current.offsetLeft + current.offsetWidth - root.clientWidth;
      } else if (root && current.offsetLeft < root.scrollLeft) {
        root.scrollLeft = current.offsetLeft;
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    for (const button of root.querySelectorAll("button")) observer.observe(button);
    return () => observer.disconnect();
  }, [active, steps]);
  return <nav ref={nav} className="builder-flow-steps" aria-label={label}>
    <span className="builder-flow-capsule" aria-hidden="true" />
    {steps.map(({ value, label, compact }) => <button key={value} type="button" aria-current={active === value ? "step" : undefined}
      aria-label={compact ? label : undefined} onClick={() => onChange(value)}>
      {compact ? <><span className="builder-flow-full">{label}</span><span className="builder-flow-compact">{compact}</span></> : label}
    </button>)}
  </nav>;
}

export function FlowHeading({ id, title, tip, progress, scene, festive }: {
  id: string; title: string; tip: string; progress?: string; scene: keyof typeof guides; festive?: boolean;
}) {
  return <header className="builder-flow-heading">
    <div>
      {progress && <p className="builder-flow-progress">{progress}</p>}
      <h2 id={id} tabIndex={-1}>{title}</h2>
    </div>
    {!guides[scene].after && <ShumGuide key={scene} scene={scene} tip={tip} festive={festive} />}
  </header>;
}

export function FlowPrompt({ scene, tip }: { scene: keyof typeof guides; tip: string }) {
  if (!guides[scene].after) return null;
  return <aside className="builder-flow-prompt" data-scene={scene}><ShumGuide scene={scene} tip={tip} /></aside>;
}

export function ShumGuide({ scene, tip, festive }: { scene: keyof typeof guides; tip: string; festive?: boolean }) {
  const pose = festive ? "holiday" : guides[scene].pose;
  return <details className="builder-shum" data-pose={pose}>
    <summary aria-label="Подсказка от ШУМа" title="Подсказка от ШУМа">
      <Image src={`/images/shum/${pose}.png`} alt="" width={122} height={100} />
    </summary>
    <p>{tip}</p>
  </details>;
}

export function FieldHint({ label, children }: { label: string; children: ReactNode }) {
  return <details className="builder-field-hint">
    <summary><CircleHelp size={17} aria-hidden="true" />{label}</summary>
    <div>{children}</div>
  </details>;
}
