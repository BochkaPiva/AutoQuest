import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock3, Eye, Flag, MapPin, NotebookText, UserRound } from "lucide-react";
import { channelScript } from "@/lib/second-channel";
import { storyCatalog, storyKindLabels, storySourceLabels } from "@/lib/story-builder";
import { GameMediaPlayer } from "@/components/game-media-player";
import { GamePreparation } from "@/components/game-preparation";
import { SelectField } from "@/components/select-field";
import { WorkspaceLink } from "@/components/workspace-transition";
import { draftMediaUrl } from "@/lib/game-media";
import { builderCodeClass, builderMapUrl, clockGateLabels, draftBuilderPath, gameFormatLabels, gameKindLabels, type BuilderDraft, type BuilderStage, type BuilderWorkspace } from "@/lib/game-builder";
import type { OperatorGame } from "@/lib/game-operations";
import { serverSupabase } from "@/lib/supabase/server";
import { DraftRun } from "../builder/draft-preview";
import { DetailLine, Notice } from "./control-details";
import { EmptyState, StatusLabel } from "./command-desk";
import { StageSegments } from "./control-interactions";
import { controlUrl } from "./control-shell";
import { auditLabel, handle, together, when, type ControlDetail, type ControlRow } from "./control-data";
import { ModerationForm } from "./moderation-form";
import "../builder/builder.css";
import "./control-review.css";

const stageType = (stage: BuilderStage) => stage.clockGate ? clockGateLabels[stage.clockGate]
  : stage.riddle || stage.media?.riddle || stage.answers?.length ? "Загадка" : "Короткая остановка";
const stageNumber = (index: number) => String(index + 1).padStart(2, "0");

async function PublishedGameLinks({ draft }: { draft: string }) {
  const supabase = await serverSupabase();
  if (!supabase) return null;
  const [workspace, assignments] = await Promise.all([
    supabase.rpc("game_builder_workspace"),
    supabase.rpc("operator_games"),
  ]);
  const game = (workspace.data as BuilderWorkspace | null)?.drafts.find(item => item.id === draft)?.gameId;
  if (!game) return null;
  const assigned = (assignments.data as OperatorGame[] | null)?.find(entry => entry.id === game);
  return <div className="control-actions">
    <Link className="control-button" href={`/games/${game}`}>Открыть анонс</Link>
    {assigned && <WorkspaceLink className="control-button is-primary" href={`/operations/${game}`}>{assigned.startOnly ? "Запуск игры" : "Пульт игры"}</WorkspaceLink>}
  </div>;
}

export function ReviewDetail({ row, draft, detail, fields, view, step, destination, ownDraft }: {
  row: ControlRow; draft?: BuilderDraft | null; detail: ControlDetail; fields: Record<string, string | undefined>;
  view?: string; step?: string; destination: string; ownDraft: boolean;
}) {
  const stages = draft?.payload.stages ?? [];
  const signalStage = stages.find(stage => stage.codes?.some(code => code.isShumSignal));
  const index = Math.max(0, stages.findIndex(stage => stage.id === step));
  const selected = stages[index];
  const required = selected?.codes.filter(code => !code.isBonus).length ?? 0;
  const completion = selected?.completion;
  const gis = builderMapUrl("gisUrl", selected?.gisUrl);
  const yandex = builderMapUrl("yandexUrl", selected?.yandexUrl);
  const answers = selected?.answers ?? [];
  const hints = selected?.hints ?? [];
  const channel = selected?.channel && channelScript(selected.channel);
  const story = selected?.story ?? [];
  const catalog = storyCatalog(stages);
  const hasMedia = Object.values(selected?.media ?? {}).some(Boolean) || hints.some(hint => hint.media)
    || channel?.roles.some(role => role.media) || story.some(item => item.media);
  const href = (panel?: string, stage?: string) => controlUrl("game_review", { ...fields, item: row.id, view: panel, step: stage });
  const list = <div>{stages.map((stage, position) => <DetailLine key={stage.id} title={`${stageNumber(position)} · ${stage.title || "Без названия"}`}
    sub={together(stageType(stage), stage.codes.length ? `${stage.codes.length} кодов` : undefined,
      stage.story?.length ? `Предметов · ${stage.story.length}` : undefined)} href={href("stage", stage.id)} />)}</div>;
  const history = <section><h3>История решений</h3>{detail.history?.length ? detail.history.map((event, position) => <div key={position}>
    <DetailLine icon={NotebookText} title={auditLabel(event.action)} sub={together(when(event.date, row.zone), handle(event.actor))} />
    {event.reason && <Notice title="Замечание">{event.reason}</Notice>}</div>) : <EmptyState>Решений пока нет.</EmptyState>}</section>;

  if ((view === "codes" || view === "media") && selected) return <>
    <header className="control-entity-head"><div><h2>{view === "codes" ? "Коды этапа" : "Материалы этапа"}</h2><p>{selected.title} · этап {stageNumber(index)} / {stageNumber(stages.length - 1)}</p></div>
      <Link href={href("stage", selected.id)} className="control-button">К этапу</Link>
    </header>
    {view === "codes" ? <>
      {[false, true].map(bonus => <section key={String(bonus)}><h3>{bonus ? "Бонусные" : "Обязательные"}</h3>
        {selected.codes.some(code => Boolean(code.isBonus) === bonus) ? selected.codes.filter(code => Boolean(code.isBonus) === bonus).map((code, position) =>
          <DetailLine key={position} icon={Flag} title={code.value} sub={code.isShumSignal ? "Пасхалка ШУМа" : undefined}>
            Класс {builderCodeClass(code)}
          </DetailLine>) : <EmptyState>Кодов нет.</EmptyState>}</section>)}
    </> : <>
      {channel?.roles.map((role,i) => role.media && <section key={i}><h3>Второй канал · {role.title}</h3>
        <GameMediaPlayer asset={role.media} url={draftMediaUrl(row.id,role.media.id)} label={role.title} /></section>)}
      {story.map(item => item.media && <section key={item.id}><h3>Инвентарь · {item.title}</h3>
        <GameMediaPlayer asset={item.media} url={draftMediaUrl(row.id, item.media.id)} label={item.title} /></section>)}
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
    <nav className="control-tabs review-tabs" aria-label="Разделы проверки маршрута">
      <Link href={href()} aria-current={!view || !draft && view !== "history" ? "page" : undefined}>Обзор</Link>
      {selected && <Link href={href("stage", selected.id)} prefetch={false} aria-current={view === "stage" ? "page" : undefined}>Маршрут · {stages.length}</Link>}
      {selected && <Link href={href("preview", selected.id)} prefetch={false} aria-current={view === "preview" ? "page" : undefined}>Прогон</Link>}
      <Link href={href("history")} aria-current={view === "history" ? "page" : undefined}>История</Link>
    </nav>
    {view === "preview" && draft ? <DraftRun key={`${row.id}/${draft.version}/${index}`} draft={row.id} payload={draft.payload} startAt={index} uploads={[]} review />
      : view === "history" ? history : view === "stage" && selected ? <>
      <div className="control-section-head"><h3>{stageNumber(index)} / {selected.title}</h3><StatusLabel label={stageType(selected)} /></div>
      <StageSegments completed={index} current={index + 1} total={stages.length} label="Этапы маршрута" />
      {channel && <section><h3>Второй канал · {channel.required ? "обязательный" : "по желанию"}</h3>
        <p>{channel.intro}</p>
        {channel.roles.map((role,i) => <details key={i}><summary>{i+1}. {role.title}</summary>
          <p className="control-prose">{role.text}</p>
          {channel.mode === "individual" && <p>Ответ — {role.answer}</p>}</details>)}
        {channel.mode === "shared" && <p>Общий ответ — {channel.answer}</p>}
        <p className="control-prose">{channel.ending}</p></section>}
      {story.length > 0 && <section><h3>Инвентарь экипажа · {story.length}</h3>
        {story.map(item => <details key={item.id}>
          <summary>{item.title} · {storyKindLabels[item.kind]}</summary>
          <p>{storySourceLabels[item.source]}{item.source === "secret" && <> · <code>{item.code}</code></>}</p>
          {item.source === "set" && item.requires?.map(id => {
            const part = catalog.find(entry => entry.item.id === id);
            return part ? <DetailLine key={id} title={part.item.title} sub={`Этап ${part.index + 1}`}
              href={href("stage", part.stage.id)} /> : <p key={id}>Предмет удалён</p>;
          })}
          <p className="control-prose">{item.text}</p>
          {item.reaction && <p className="control-prose">ШУМ · {item.reaction}</p>}
          {item.reveal && <p className="control-prose">{item.kind === "token" ? "При списании жетона" : "При применении"} · {item.reveal}</p>}
          {item.media && <Link href={href("media", selected.id)}>Вложение предмета</Link>}
        </details>)}
      </section>}
      {selected.riddle && <section><h3>Загадка</h3><p className="control-prose">{selected.riddle}</p></section>}
      {answers.length > 0 && <section><h3>{selected.clockGate ? "Код заглушки" : "Допустимые ответы"}</h3>
        {answers.map((answer, position) => <p key={position} className="control-prose"><code>«{answer}»</code></p>)}</section>}
      {selected.reviewSolution?.trim() && <section><h3>Разбор загадки</h3><p className="control-prose">{selected.reviewSolution}</p></section>}
      {selected.pointLabel && <section><h3>{answers.length ? "После решения" : "Локация"}</h3><DetailLine icon={MapPin} title={selected.pointLabel}>
        {selected.latitude != null && selected.longitude != null ? `${selected.latitude}, ${selected.longitude}` : null}</DetailLine>
        {(gis || yandex) && <div className="control-actions">
          {gis && <a className="control-button" href={gis} target="_blank" rel="noopener noreferrer">2ГИС</a>}
          {yandex && <a className="control-button" href={yandex} target="_blank" rel="noopener noreferrer">Яндекс Карты</a>}
        </div>}</section>}
      {selected.task && <section><h3>{selected.clockGate ? "Инструкция" : "Задание на месте"}</h3><p className="control-prose">{selected.task}</p></section>}
      {hasMedia && <DetailLine icon={Eye} title="Материалы этапа" href={href("media", selected.id)} />}
      {!selected.clockGate && <section><h3>Коды и сдача</h3><DetailLine icon={Flag} title="Обязательные" href={href("codes", selected.id)}>{required}</DetailLine>
        {selected.codes.some(code => code.isBonus) && <DetailLine icon={Flag} title="Бонусные" href={href("codes", selected.id)}>{selected.codes.filter(code => code.isBonus).length}</DetailLine>}
        <DetailLine title="Порог сдачи" sub={completion ? "Экипаж подтверждает сдачу" : "Автоматическая сдача"}>
          {completion?.threshold ?? required} из {required}</DetailLine>
        {completion && <>
          <DetailLine title="Лимит сливов">{completion.skipLimit ? `${completion.skipLimit} · +${completion.skipPenaltyMinutes} мин. за каждый` : "Без сливов"}</DetailLine>
          <DetailLine title="Сдача по таймеру" sub={completion.surrenderAfterMinutes ? "От открытия поиска. Штраф зависит от числа недостающих кодов." : undefined}>
            {completion.surrenderAfterMinutes ? `Через ${completion.surrenderAfterMinutes} мин.` : "Отключена"}</DetailLine>
        </>}
      </section>}
      {(selected.hint || selected.media?.hint) && <section><h3>Подсказка</h3><DetailLine icon={Clock3} title="От начала этапа">{selected.hintDelaySeconds} с</DetailLine>
        {selected.hint && <p className="control-prose">{selected.hint}</p>}</section>}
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
        {draft && <>
          <DetailLine icon={Flag} title="Тип игры">{gameKindLabels[draft.payload.gameKind ?? "main"]}</DetailLine>
          <DetailLine icon={Flag} title="Формат игры">
            {draft.payload.gameFormat ? gameFormatLabels[draft.payload.gameFormat] : "Не указан"}
          </DetailLine>
          {signalStage && <DetailLine icon={Flag} title="Пасхалка ШУМа" sub={signalStage.title}
            href={href("codes", signalStage.id)}>{signalStage.codes.find(code => code.isShumSignal)?.value}</DetailLine>}
          {draft.payload.gameKind === "prequel" && <DetailLine icon={Flag} title="Основная игра"
            href={draft.mainGame ? `/games/${draft.mainGame.id}` : undefined}
            sub={draft.mainGame && when(draft.mainGame.startsAt, row.zone)}>
            {draft.mainGame?.title ?? (draft.payload.mainGameId ? "Игра недоступна" : "Без привязки")}
          </DetailLine>}
          {draft.payload.prequelId && <DetailLine icon={Flag} title="Приквел"
            href={draft.prequel ? `/games/${draft.prequel.id}` : undefined}
            sub={draft.prequel && when(draft.prequel.startsAt, row.zone)}>
            {draft.prequel?.title ?? "Приквел недоступен или уже привязан"}
          </DetailLine>}
          <DetailLine icon={Clock3} title="Закрытие регистрации">{when(draft.payload.registrationClosesAt, row.zone)}</DetailLine>
          <DetailLine icon={Clock3} title="Длительность">{draft.payload.durationMinutes} мин.</DetailLine>
          <DetailLine icon={UserRound} title="Игроков в экипаже">{draft.payload.minPlayers}–{draft.payload.maxPlayers}</DetailLine>
          <DetailLine icon={Flag} title="Рейтинг сезона">{draft.payload.ranked ? "Зачётная игра" : "Вне зачёта"}</DetailLine>
        </>}
        {draft?.payload.meetingPoint && <DetailLine icon={MapPin} title="Точка сбора">{draft.payload.meetingPoint}</DetailLine>}
        <DetailLine icon={NotebookText} title={row.status === "pending" ? "Отправлено" : "Обновлено"}>{when(row.createdAt, row.zone)}</DetailLine>
        <DetailLine icon={UserRound} title="Автор">{handle(row.nickname)}</DetailLine>
        {stages.length > 0 && <DetailLine icon={Flag} title="Этапы">{stages.length}</DetailLine>}
      </section>
      {draft?.payload.summary && <section><h3>Описание в афише</h3><p className="control-prose">{draft.payload.summary}</p></section>}
      <GamePreparation territory={draft?.payload.territory} equipment={draft?.payload.equipment} />
      {(draft?.payload.intro || draft?.payload.introMedia) && <section><h3>Вступление</h3>
        {draft.payload.intro && <p className="control-prose">{draft.payload.intro}</p>}
        {draft.payload.introMedia && <GameMediaPlayer asset={draft.payload.introMedia}
          url={draftMediaUrl(row.id, draft.payload.introMedia.id)} label="Вступление" />}</section>}
      {draft?.payload.lateBonuses && <p className="control-muted">Бонусы с пройденных этапов принимаются до конца игры.</p>}
      {stages.length > 0 && <section><div className="control-section-head"><h3>Маршрут</h3></div>
        <Link className="control-button is-primary" href={href("preview")} prefetch={false}><Eye aria-hidden="true" />Проверить игру</Link>
        {list}</section>}
      {row.reason && <Notice title="Замечание">{row.reason}</Notice>}
      {ownDraft && row.status === "approved" && <PublishedGameLinks draft={row.id} />}
      {ownDraft && row.status === "changes_requested" && <Link className="control-button is-primary" href={draftBuilderPath(row.id)}>
        Открыть редактор
      </Link>}
      {!draft && row.status === "pending" && <Notice title="Версия недоступна">Обнови список и открой версию на проверке.</Notice>}
    </>}
    {draft?.canDecide && draft.version === row.reviewVersion && row.status === "pending" && <div className="control-actions control-dock review-decisions" key={`${row.id}/${row.reviewVersion}`}>
      <ModerationForm request={randomUUID()} target={row.id} action="revise_game" label="Вернуть" title="Вернуть маршрут"
        confirm="Вернуть автору" reviewVersion={row.reviewVersion} reason destination={destination} context={`${row.name} · версия ${row.reviewVersion}`}>
        <SelectField key={view === "stage" ? selected?.id : "all"} label="Этап" name="reviewStage" defaultValue={view === "stage" ? String(index + 1) : ""}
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
