import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock3, Eye, Flag, MapPin, NotebookText, UserRound } from "lucide-react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { GamePreparation } from "@/components/game-preparation";
import { SelectField } from "@/components/select-field";
import { draftMediaUrl } from "@/lib/game-media";
import { builderCodeClass, type BuilderDraft, type BuilderStage } from "@/lib/game-builder";
import { DraftPreview } from "../builder/draft-preview";
import { DetailLine, Notice } from "./control-details";
import { EmptyState, StatusLabel } from "./command-desk";
import { StageSegments } from "./control-interactions";
import { controlUrl } from "./control-shell";
import { auditLabel, handle, together, when, type ControlDetail, type ControlRow } from "./control-data";
import { ModerationForm } from "./moderation-form";
import "../builder/builder.css";

const stageType = (stage: BuilderStage) => stage.riddle || stage.media?.riddle || stage.answers?.length ? "Загадка" : "Короткая остановка";
const stageNumber = (index: number) => String(index + 1).padStart(2, "0");

export function ReviewDetail({ row, draft, detail, fields, view, step, destination }: {
  row: ControlRow; draft?: BuilderDraft | null; detail: ControlDetail; fields: Record<string, string | undefined>;
  view?: string; step?: string; destination: string;
}) {
  const stages = draft?.payload.stages ?? [];
  const index = Math.max(0, stages.findIndex(stage => stage.id === step));
  const selected = stages[index];
  const answers = selected?.answers ?? [];
  const hints = selected?.hints ?? [];
  const hasMedia = Object.values(selected?.media ?? {}).some(Boolean) || hints.some(hint => hint.media);
  const href = (panel?: string, stage?: string) => controlUrl("game_review", { ...fields, item: row.id, view: panel, step: stage });
  const list = <div>{stages.map((stage, position) => <DetailLine key={stage.id} title={`${stageNumber(position)} · ${stage.title || "Без названия"}`}
    sub={together(stageType(stage), stage.codes.length ? `${stage.codes.length} кодов` : undefined)} href={href("stage", stage.id)} />)}</div>;
  const history = <section><h3>История решений</h3>{detail.history?.length ? detail.history.map((event, position) => <div key={position}>
    <DetailLine icon={NotebookText} title={auditLabel(event.action)} sub={together(when(event.date, row.zone), handle(event.actor))} />
    {event.reason && <Notice title="Замечание">{event.reason}</Notice>}</div>) : <EmptyState>Решений пока нет.</EmptyState>}</section>;

  if (view === "preview" && selected && draft) return <div className="control-preview">
    <section><div className="control-section-head"><h3>Этапы</h3><Link href={href()}>Закрыть</Link></div>
      {stages.map((stage, position) => <DetailLine key={stage.id} title={`${stageNumber(position)} · ${stage.title}`} href={href("preview", stage.id)} />)}
      <Notice title="Тестовый прогон">Ответы здесь не влияют на результаты игры.</Notice></section>
    <DraftPreview key={selected.id} draft={row.id} stage={selected} intro={draft.payload.intro} introMedia={draft.payload.introMedia}
      duration={draft.payload.durationMinutes * 60} position={index + 1} total={stages.length} />
  </div>;

  if ((view === "codes" || view === "media") && selected) return <>
    <header className="control-entity-head"><div><h2>{view === "codes" ? "Коды этапа" : "Материалы этапа"}</h2><p>{selected.title} · этап {stageNumber(index)} / {stageNumber(stages.length - 1)}</p></div>
      <Link href={href("stage", selected.id)} className="control-button control-desktop">К этапу</Link>
    </header>
    {view === "codes" ? <>
      {[false, true].map(bonus => <section key={String(bonus)}><h3>{bonus ? "Бонусные" : "Обязательные"}</h3>
        {selected.codes.some(code => Boolean(code.isBonus) === bonus) ? selected.codes.filter(code => Boolean(code.isBonus) === bonus).map((code, position) =>
          <DetailLine key={position} icon={Flag} title={code.value}>Класс {builderCodeClass(code)}</DetailLine>) : <EmptyState>Кодов нет.</EmptyState>}</section>)}
      {selected.hint && <section><h3>Подсказка</h3><Notice title={`Через ${selected.hintDelaySeconds} с`}>{selected.hint}</Notice></section>}
    </> : <>
      {(["riddle", "task", "hint"] as const).map(slot => {
        const media = selected.media?.[slot];
        const label = slot === "riddle" ? "Вложение загадки" : slot === "task" ? "Вложение задания" : "Вложение подсказки";
        return media && <section key={slot}><h3>{label}</h3><p className="control-muted">{media.name ?? media.mime} · {Math.ceil(media.bytes / 1024)} КБ</p>
          <GameMediaPlayer asset={media} url={draftMediaUrl(row.id, media.id)} label={label} /></section>;
      })}
      {hints.map((hint, position) => hint.media && <section key={hint.id}><h3>Вложение подсказки {position + 1}</h3>
        <GameMediaPlayer asset={hint.media} url={draftMediaUrl(row.id, hint.media.id)} label={`Подсказка ${position + 1}`} /></section>)}
      {!hasMedia && <EmptyState>Вложений нет.</EmptyState>}
    </>}
  </>;

  return <>
    <header className="control-entity-head"><div><h2>{row.name}</h2><p>{together(row.city, handle(row.nickname), row.reviewVersion ? `версия ${row.reviewVersion}` : undefined)}</p></div>
      <StatusLabel state={row.status} label={row.status === "pending" ? "На согласовании" : undefined} /></header>
    <nav className="control-tabs" aria-label="Разделы проверки маршрута">
      <Link href={href()} aria-current={!view ? "page" : undefined}>Обзор</Link>
      <Link href={href("stage", selected?.id)} prefetch={false} aria-current={view === "stage" ? "page" : undefined}>Маршрут{stages.length > 0 && ` · ${stages.length}`}</Link>
      <Link href={href("history")} aria-current={view === "history" ? "page" : undefined}>История</Link>
    </nav>
    {view === "history" ? history : view === "stage" && selected ? <>
      <div className="control-section-head"><h3>{stageNumber(index)} / {selected.title}</h3><StatusLabel label={stageType(selected)} /></div>
      <StageSegments completed={index} current={index + 1} total={stages.length} label="Этапы маршрута" />
      <section><h3>Условие</h3><p className="control-prose">{selected.riddle || selected.task || "Текст не добавлен."}</p>
        {hasMedia && <DetailLine icon={Eye} title="Материалы этапа" href={href("media", selected.id)} />}</section>
      {answers.length > 0 && <section><h3>Допустимые ответы</h3><p className="control-prose">{answers.join(" · ")}</p></section>}
      {selected.reviewSolution?.trim() && <section><h3>Разбор загадки</h3><p className="control-prose">{selected.reviewSolution}</p></section>}
      {selected.pointLabel && <section><h3>После решения</h3><DetailLine icon={MapPin} title={selected.pointLabel} sub="Открытие точки">
        {selected.latitude != null && selected.longitude != null ? `${selected.latitude}, ${selected.longitude}` : "—"}</DetailLine></section>}
      <section><h3>Коды</h3><DetailLine icon={Flag} title="Обязательные" href={href("codes", selected.id)}>{selected.codes.filter(code => !code.isBonus).length}</DetailLine>
        {selected.codes.some(code => code.isBonus) && <DetailLine icon={Flag} title="Бонусные" href={href("codes", selected.id)}>{selected.codes.filter(code => code.isBonus).length}</DetailLine>}
      </section>
      {(selected.hint || selected.media?.hint) && <section><h3>Подсказка</h3><DetailLine icon={Clock3} title={selected.hint ? "Текстовая подсказка" : "Вложение подсказки"} sub="После начала этапа">{selected.hintDelaySeconds} с</DetailLine></section>}
      {hints.length > 0 && <section><h3>Подсказки</h3>{hints.map((hint, position) => <div key={hint.id}>
        <DetailLine icon={Clock3} title={`Подсказка ${position + 1}`}
          sub={hint.phase === "riddle" ? "От открытия загадки" : "От открытия поиска"}>{hint.delaySeconds} с</DetailLine>
        {hint.text && <p className="control-prose">{hint.text}</p>}
      </div>)}</section>}
      <nav className="control-stage-nav" aria-label="Переключение этапов">
        {index > 0 && <Link className="control-button" href={href("stage", stages[index - 1].id)}><ChevronLeft />Предыдущий</Link>}
        {index + 1 < stages.length && <Link className="control-button is-primary" href={href("stage", stages[index + 1].id)}>Следующий<ChevronRight /></Link>}
      </nav>
    </> : <>
      <section><h3>{row.status === "pending" ? "Версия на проверке" : "Сведения о маршруте"}</h3>
        <DetailLine icon={Clock3} title="Дата запуска">{when(row.startsAt, row.zone)}</DetailLine>
        <DetailLine icon={NotebookText} title={row.status === "pending" ? "Отправлено" : "Обновлено"}>{when(row.createdAt, row.zone)}</DetailLine>
        <DetailLine icon={UserRound} title="Автор">{handle(row.nickname)}</DetailLine>
        {stages.length > 0 && <DetailLine icon={Flag} title="Этапы">{stages.length}</DetailLine>}
      </section>
      <GamePreparation territory={draft?.payload.territory} equipment={draft?.payload.equipment} />
      {draft?.payload.lateBonuses && <p className="control-muted">Бонусы с пройденных этапов принимаются до конца игры.</p>}
      {stages.length > 0 && <section><div className="control-section-head"><h3>Маршрут</h3><Link href={href("preview", selected?.id)} prefetch={false}>Предпросмотр →</Link></div>{list}</section>}
      {row.reason && <Notice title="Замечание">{row.reason}</Notice>}
      {!draft && row.status === "pending" && <Notice title="Версия недоступна">Обнови список и открой версию на проверке.</Notice>}
    </>}
    {draft?.canDecide && draft.version === row.reviewVersion && row.status === "pending" && <div className="control-actions control-dock">
      <ModerationForm request={randomUUID()} target={row.id} action="revise_game" label="Вернуть" title="Вернуть маршрут"
        confirm="Вернуть автору" reviewVersion={row.reviewVersion} reason destination={destination} context={`${row.name} · версия ${row.reviewVersion}`}>
        <SelectField label="Этап" name="reviewStage" defaultValue={view === "stage" ? String(index + 1) : ""}
          options={[{ value: "", label: "Весь маршрут" }, ...stages.map((stage, position) => ({
            value: String(position + 1), label: `${stageNumber(position)} · ${stage.title}`,
          }))]} />
      </ModerationForm>
      <ModerationForm request={randomUUID()} target={row.id} action="reject_game" label="Отклонить" title="Отклонить маршрут"
        confirm="Отклонить окончательно" reviewVersion={row.reviewVersion} reason danger destination={destination} context={`${row.name} · версия ${row.reviewVersion}`}>
        <Notice title="Заявка будет закрыта">Автор увидит причину отказа в «Моих играх».</Notice>
      </ModerationForm>
      <ModerationForm request={randomUUID()} target={row.id} action="approve_game" label="Одобрить и опубликовать" confirm="Опубликовать"
        reviewVersion={row.reviewVersion} destination={destination} context={`${row.name} · версия ${row.reviewVersion}`}>
        <DetailLine icon={Clock3} title="Запуск" sub={row.city}>{when(row.startsAt, row.zone)}</DetailLine>
        <Notice title="Публикуется проверенная версия">Регистрация откроется после публикации.</Notice>
      </ModerationForm>
    </div>}
    {draft && !draft.canDecide && row.status === "pending" && <Notice title="Решение принимает комендант города">
      Этот маршрут открыт для просмотра.
    </Notice>}
  </>;
}
