"use client";

import { ArrowDown, Bell, Check, CircleHelp, RadioTower, Send } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { SelectField } from "@/components/select-field";
import { commandNotificationsPath, noticeAudiences, type CommandNoticeWorkspace, type NoticeCounts, type NoticeScope } from "@/lib/command-notifications";
import { AdminFactor } from "../admin-factor";
import { previewNotice, sendNotice, type ComposerValues } from "./actions";

const feedback: Record<string, string> = {
  unavailable: "Сервис сейчас недоступен. Проверь связь и повтори.",
  changed: "Аудитория или доступность каналов изменились. Проверь получателей ещё раз.",
  expired: "Предпросмотр устарел. Проверь получателей ещё раз.",
  forbidden: "Текущая роль не позволяет отправить сообщение этой аудитории.",
  format: "Проверь аудиторию, заголовок и текст.",
  empty: "Для выбранной аудитории сейчас нет получателей.",
};

function countsView(counts: NoticeCounts) {
  return <dl className="notice-counts">
    <div><dt>В приложении</dt><dd>{counts.inbox}</dd></div>
    <div><dt>Push-устройств</dt><dd>{counts.push}</dd></div>
    <div><dt>В Telegram</dt><dd>{counts.telegram}</dd></div>
  </dl>;
}

function MissingSubscriptions({ counts, push, telegram }: { counts: NoticeCounts; push: boolean; telegram: boolean }) {
  return <>
    {push && !counts.push && <p className="control-muted">В этой аудитории нет устройств с подпиской на Push для выбранного типа сообщений.</p>}
    {telegram && !counts.telegram && <p className="control-muted">В этой аудитории никто не включил Telegram для выбранного типа сообщений с доступным чатом ШУМа.</p>}
  </>;
}

export function NoticeComposer({ workspace, channels }: {
  workspace: CommandNoticeWorkspace; channels: { push: boolean; telegram: boolean };
}) {
  const defaults: ComposerValues = { scope: "city", city: workspace.cities[0]?.slug ?? "", game: "", title: "",
    body: "", push: false, telegram: false };
  const [values, setValues] = useState(defaults);
  const [review, setReview] = useState<{ id: string; counts: NoticeCounts }>();
  const [sent, setSent] = useState<NoticeCounts>();
  const [result, setResult] = useState("");
  const [pending, start] = useTransition();
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const editorial = values.scope === "platform" || values.scope === "city";
  const availableGames = workspace.games.filter(game => game.city === values.city &&
    (values.scope !== "game_active" || game.phase === "active" || game.phase === "paused"));
  const city = workspace.cities.find(city => city.slug === values.city);
  const game = availableGames.find(game => game.id === values.game);

  function update(patch: Partial<ComposerValues>) {
    setValues(current => ({ ...current, ...patch }));
    setReview(undefined);
    setSent(undefined);
    setResult("");
  }

  function prepare() {
    setResult("");
    start(async () => {
      try {
        const response = await previewNotice(values);
        if (response.result === "ready" && response.id && response.counts) {
          setReview({ id: response.id, counts: response.counts });
        } else setResult(response.result);
      } catch { setResult("unavailable"); }
      requestAnimationFrame(() => previewHeading.current?.focus());
    });
  }

  function confirm() {
    if (!review) return;
    setResult("");
    start(async () => {
      try {
        const response = await sendNotice(review.id);
        if (response.result === "sent" && response.counts) {
          setSent(response.counts);
          setReview(undefined);
          return;
        }
        if (["changed", "expired", "forbidden"].includes(response.result)) setReview(undefined);
        setResult(response.result);
      } catch { setResult("unavailable"); }
    });
  }

  return <>
    <div className="notice-composition">
      <form className="notice-draft" onSubmit={event => { event.preventDefault(); prepare(); }}>
        <h2 ref={formHeading} tabIndex={-1}>Новое сообщение</h2>
        <fieldset disabled={pending || Boolean(sent)}>
          <SelectField id="notice-audience" label="Аудитория" value={values.scope} onValueChange={scope => update({
            scope: scope as NoticeScope, city: scope === "platform" ? "" : values.city || defaults.city, game: "",
          })} options={Object.entries(noticeAudiences).filter(([scope]) => scope !== "platform" || workspace.owner)
            .map(([value, { label }]) => ({ value, label }))} disabled={pending || Boolean(sent)} />
          <p className="control-muted notice-audience-help">{noticeAudiences[values.scope].description}</p>
          {values.scope !== "platform" && <SelectField id="notice-city" label="Город" value={values.city}
            onValueChange={city => update({ city, game: "" })} options={workspace.cities.map(city => ({ value: city.slug, label: city.name }))}
            disabled={pending || Boolean(sent)} />}
          {values.scope !== "platform" && <SelectField id="notice-game" label={editorial ? "Игра в анонсе" : "Игра"}
            value={values.game} onValueChange={game => update({ game })} required={!editorial}
            options={[{ value: "", label: editorial ? "Без привязки к игре" : "Выбери игру" },
              ...availableGames.map(game => ({ value: game.id, label: game.title }))]} disabled={pending || Boolean(sent)} />}
          {!editorial && !availableGames.length && <p className="control-muted">В этом городе пока нет игры для выбранной аудитории.</p>}
          <label htmlFor="notice-title">Заголовок</label>
          <input id="notice-title" className="field" placeholder="Открыта запись на игру"
            value={values.title} onChange={event => update({ title: event.target.value })} minLength={3} maxLength={80} required />
          <label htmlFor="notice-body">Текст</label>
          <textarea id="notice-body" className="field" rows={6} placeholder="Что произошло и что нужно сделать игроку"
            value={values.body} onChange={event => update({ body: event.target.value })} minLength={3} maxLength={800} required />
          <small className="control-muted notice-length">{values.body.length} / 800</small>
          <div className="notice-channels">
            <label><input type="checkbox" checked disabled /> В приложении</label>
            <label><input type="checkbox" checked={values.push} disabled={!channels.push}
              onChange={event => update({ push: event.target.checked })} /> Web Push</label>
            <label><input type="checkbox" checked={values.telegram} disabled={!channels.telegram}
              onChange={event => update({ telegram: event.target.checked })} /> ШУМ в Telegram</label>
          </div>
          <details className="notice-channel-help"><summary><CircleHelp size={15} aria-hidden="true" /> Как работают каналы</summary>
            <p>Внешние уведомления получат только согласившиеся игроки. Анонсы доставляются с 09:00 до 22:00 по времени игрока.
              Игровые сообщения уходят сразу. Внешнее уведомление об игре не содержит её деталей.</p>
          </details>
          <button type="submit" className="control-button is-primary" disabled={pending || !editorial && !values.game}>
            <ArrowDown aria-hidden="true" />{pending && !review ? "Проверяем…" : "Проверить получателей"}
          </button>
        </fieldset>
      </form>

      <section className="notice-preview" aria-labelledby="notice-preview-title">
        <h2 id="notice-preview-title" ref={previewHeading} tabIndex={-1}>Предпросмотр</h2>
        <article className="notice-preview-card">
          <div>
            <small><Bell size={14} aria-hidden="true" />{game?.title ?? (values.scope === "platform" ? "Все города" : city?.name) ?? "Командование"}</small>
            <h3>{values.title.trim() || "Заголовок"}</h3>
            <p>{values.body.trim() || "Здесь появится текст сообщения."}</p>
          </div>
        </article>
        {result === "mfa" ? <AdminFactor destination={commandNotificationsPath} automatic onVerified={confirm} />
          : result && <div role="alert" className="notice-feedback">
          <p>{feedback[result] ?? feedback.unavailable}</p>
        </div>}
        {review ? <>
          {countsView(review.counts)}
          <MissingSubscriptions counts={review.counts} push={values.push} telegram={values.telegram} />
          {review.counts.deferred > 0 && <p className="control-muted">Уведомлений после тихих часов: {review.counts.deferred}.</p>}
          <button type="button" className="control-button" disabled={pending} onClick={() => formHeading.current?.focus()}>Изменить сообщение</button>
          <button type="button" className="control-button is-primary" disabled={pending} onClick={confirm}>
            <Send aria-hidden="true" />{pending ? "Отправляем…" : "Отправить сообщение"}
          </button>
        </> : sent ? <div className="notice-sent" role="status">
          <h3><Check aria-hidden="true" />Сообщение опубликовано</h3>
          {countsView(sent)}
          {sent.push + sent.telegram > 0 ? <p>Внешние уведомления поставлены в очередь.</p>
            : <p>Сообщение опубликовано только в приложении.</p>}
          <MissingSubscriptions counts={sent} push={values.push} telegram={values.telegram} />
          <button type="button" className="control-button" onClick={() => { update(defaults); formHeading.current?.focus(); }}>Новое сообщение</button>
        </div> : <p className="control-muted notice-awaiting"><RadioTower aria-hidden="true" />
          После проверки здесь появится число получателей по каналам.</p>}
      </section>
    </div>
  </>;
}
