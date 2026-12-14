"use client";

import { ChevronDown, Paperclip, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ChannelPreview } from "@/components/second-channel";
import { SelectField } from "@/components/select-field";
import type { BuilderMediaAsset, BuilderStage } from "@/lib/game-builder";
import { channelScript, sampleChannel, validChannel, type ChannelScript } from "@/lib/second-channel";
import { BuilderMedia } from "./builder-media";
import styles from "./channel-editor.module.css";

type Props = {
  stage: BuilderStage;
  draft: string;
  readOnly: boolean;
  update: (patch: Partial<BuilderStage>) => void;
  changeChannelMedia: (id: string, media?: BuilderMediaAsset) => void;
  setUploadBusy: (key: string, active: boolean) => void;
  setUploadError: (key: string, active: boolean) => void;
};

function RemoveButton({ label, warning, remove }: { label: string; warning: string; remove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <button type="button" className={`builder-text ${styles.remove}`} onClick={() => setConfirm(true)}>
    <Trash2 aria-hidden="true" />{label}
  </button>;
  return <div className={styles.confirm}>
    <p role="alert">{warning}</p>
    <button type="button" className="builder-text" onClick={() => setConfirm(false)}>Отмена</button>
    <button type="button" className="builder-text" onClick={remove}>Удалить</button>
  </div>;
}

export function ChannelEditor({ stage, draft, readOnly, update, changeChannelMedia, setUploadBusy, setUploadError }: Props) {
  const saved = stage.channel && channelScript(stage.channel);
  // Keep the original upload key even when an earlier role is removed.
  const channel = saved && { ...saved, roles: saved.roles.map((role, i) => ({ ...role, id: role.id ?? String(i + 1) })) };
  const awardsItems = stage.story?.some(item => item.source === "channel");
  const [confirmOff, setConfirmOff] = useState(false);
  const shared = channel?.mode === "shared";
  function edit(patch: Partial<ChannelScript>) {
    if (channel) update({ channel: { ...channel, ...patch } });
  }
  function addRole() {
    if (!channel || channel.roles.length >= 20) return;
    let n = channel.roles.length + 1;
    while (channel.roles.some(role => role.title === `Оператор ${n}`)) n++;
    edit({ roles: [...channel.roles, { id: crypto.randomUUID(), title: `Оператор ${n}`, text: "" }] });
  }

  return <section className={styles.editor} aria-label="Настройки второго канала">
    <div>
      <label className="builder-check">
        <input type="checkbox" checked={!!channel} disabled={readOnly} onChange={event => {
          if (event.target.checked) update({ channel: { ...sampleChannel } });
          else if (!awardsItems && JSON.stringify(channel) === JSON.stringify(sampleChannel)) update({ channel: undefined });
          else setConfirmOff(true);
        }} />
        <strong>Второй канал ШУМа</strong>
      </label>
      {!channel && <p className="builder-muted">Параллельное задание для 1–20 ролей. Включи канал, чтобы настроить пример с двумя операторами.</p>}
      {!readOnly && channel && confirmOff && <div className={styles.confirm}>
        <p role="alert">Отключить канал и убрать с этапа все его задания и вложения?
          {awardsItems && " Для связанных предметов в инвентаре придётся выбрать другой способ получения."}</p>
        <button type="button" className="builder-text" onClick={() => setConfirmOff(false)}>Оставить</button>
        <button type="button" className="builder-text" onClick={() => {
          setConfirmOff(false);
          update({ channel: undefined });
        }}>Отключить</button>
      </div>}
      {channel && <p className="builder-muted">Приглашение появится при открытии поиска кодов. Игроки сами выберут роли и смогут продолжать поиск.</p>}
    </div>
    {channel && <>
      <div>
        <label className="builder-check">
          <input type="checkbox" checked={channel.required} disabled={readOnly} onChange={e => edit({ required: e.target.checked })} />
          Обязателен для сдачи
        </label>
        <p className="builder-muted">{channel.required
          ? "Для обычной сдачи нужны и коды, и решение канала. При сдаче по таймеру за нерешённый канал положен штраф минимум за один код."
          : "Локацию можно сдать без решения. После сдачи канал закроется."}</p>
      </div>
      <label className="builder-field">Приглашение ШУМа и вопрос
        <textarea maxLength={1200} rows={3} value={channel.intro} onChange={e => edit({ intro: e.target.value })} />
      </label>
      <div className={styles.group}>
        <SelectField label="Как отвечают операторы" value={channel.mode} disabled={readOnly}
          options={[{ value: "shared", label: "Один общий ответ" }, { value: "individual", label: "Ответ от каждой роли" }]}
          onValueChange={value => edit({ mode: value === "individual" ? "individual" : "shared" })} />
        <p className="builder-muted">{shared
          ? "Когда все роли заняты, любой оператор может отправить общий ответ."
          : "Каждый оператор отправляет ответ за свою роль. Для решения нужны все верные ответы."} Регистр и пробелы не важны.</p>
      </div>
      <div className={styles.group}>
        <div className="builder-section-row">
          <h3>Роли · {channel.roles.length} из 20</h3>
          {!readOnly && channel.roles.length < 20 && <button className="builder-text" type="button" onClick={addRole}>
            <Plus aria-hidden="true" />Добавить роль
          </button>}
        </div>
        <p className="builder-muted">Задание и файл видит только тот, кто занял роль. Если игроков меньше, роли можно совмещать. К каждой роли можно прикрепить один PDF, снимок, аудио или видео.</p>
        {channel.roles.map((role, i) => {
          const editRole = (patch: Partial<typeof role>) => edit({ roles: channel.roles.map((r,j) => i === j ? { ...r, ...patch } : r) });
          const id = role.id;
          const missing = !role.title.trim() ? "Нет названия" : !role.text.trim() ? "Нет задания"
            : !shared && !role.answer?.trim() ? "Нет ответа" : "";
          return <details className={`builder-channel-role ${styles.role}`} key={id}>
            <summary>
              <span className={styles.index}>{String(i + 1).padStart(2, "0")}</span>
              <span>{role.title || "Без названия"}
                {missing && <small className={styles.warning}>{missing}</small>}
                {role.media && <small><Paperclip aria-hidden="true" />{role.media.name || "Вложение"}</small>}
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <div className="builder-fields">
              <label className="builder-field">Название роли
                <input value={role.title} maxLength={60} onChange={e => editRole({ title: e.target.value })} />
              </label>
              <label className="builder-field">Задание для роли
                <textarea rows={4} maxLength={1200} value={role.text} placeholder="Что нужно найти или передать другим операторам?"
                  onChange={e => editRole({ text: e.target.value })} />
              </label>
              <BuilderMedia draft={draft} stage={stage.id} readOnly={readOnly} setBusy={setUploadBusy} setFailed={setUploadError}
                slot="task" channelLabel={`Материал роли ${i + 1}`} asset={role.media} jobKey={`${stage.id}/channel/${id}`}
                change={(_, asset) => changeChannelMedia(id, asset)} />
              {!shared && <label className="builder-field">Ответ роли
                <input value={role.answer ?? ""} maxLength={80} onChange={e => editRole({ answer: e.target.value })} />
              </label>}
              {!readOnly && channel.roles.length > 1 && <RemoveButton label="Удалить роль"
                warning="Убрать роль вместе с заданием и вложением?"
                remove={() => edit({ roles: channel.roles.filter((_, j) => i !== j) })} />}
            </div>
          </details>;
        })}
      </div>
      {shared && <label className="builder-field">Общий ответ
        <input maxLength={80} value={channel.answer} onChange={e => edit({ answer: e.target.value })} />
      </label>}
      <label className="builder-field">Сообщение ШУМа для экипажа
        <textarea maxLength={1200} rows={3} placeholder="Что узнает весь экипаж после решения?"
          value={channel.ending} onChange={e => edit({ ending: e.target.value })} />
      </label>
      {!readOnly && (validChannel(channel)
        ? <ChannelPreview key={JSON.stringify(channel)} draft={draft} script={channel} />
        : <p className={styles.warning} role="status">Для пробы заполни приглашение, названия ролей, задания, ответы и финальное сообщение.</p>)}
    </>}
  </section>;
}
