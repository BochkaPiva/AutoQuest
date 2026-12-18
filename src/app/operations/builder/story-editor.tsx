"use client";

import { AlertCircle, Backpack, ChevronDown, ChevronRight, Coins, KeyRound, Paperclip, Plus, Puzzle, Search, Star, Trash2, Wrench } from "lucide-react";
import { useState } from "react";
import { SelectField } from "@/components/select-field";
import { cleanBuilderCode, generateBuilderCode, type BuilderIssue, type BuilderMediaAsset, type BuilderStage } from "@/lib/game-builder";
import { maxStoryItems, storyDependents, storyKindLabels, storySourceLabels, type storyCatalog, type StoryItem } from "@/lib/story-builder";
import { BuilderMedia } from "./builder-media";
import styles from "./story-editor.module.css";

type Catalog = ReturnType<typeof storyCatalog>;
const kindIcons = { clue: Search, key: KeyRound, fragment: Puzzle, tool: Wrench, token: Coins, souvenir: Star };
const kindOptions = Object.entries(storyKindLabels).map(([value, label]) => ({ value, label }));
const sourceOptions = Object.entries(storySourceLabels).map(([value, label]) => ({ value, label }));

export function StoryIndex({ stages, catalog, readOnly, open }: {
  stages: BuilderStage[]; catalog: Catalog; readOnly: boolean; open: (stage: string, item?: string) => void;
}) {
  if (!stages.some(stage => !stage.clockGate) || (readOnly && !catalog.length)) return null;
  return <details className={styles.index}>
    <summary><Backpack size={19} aria-hidden="true" /><strong>Инвентарь экипажа · {catalog.length}</strong>
      <ChevronDown size={17} aria-hidden="true" /></summary>
    {!readOnly && <p className="builder-muted">Выбери этап, чтобы добавить предмет или изменить условия его получения.</p>}
    {stages.map((stage, index) => {
      if (stage.clockGate || (readOnly && !stage.story?.length)) return null;
      return <div key={stage.id} className={styles.indexRow}>
        <button type="button" onClick={() => open(stage.id)}>
          <strong>{index + 1}. {stage.title.trim() || "Этап"}</strong><ChevronRight size={16} aria-hidden="true" />
        </button>
        {stage.story?.map(item => <button key={item.id} type="button" onClick={() => open(stage.id, item.id)}>
          <span>{item.title.trim() || "Без названия"}</span><small>{storySourceLabels[item.source]}</small>
        </button>)}
      </div>;
    })}
  </details>;
}

function SetChooser({ catalog, item, onChange }: { catalog: Catalog; item: StoryItem; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const current = catalog.find(row => row.item.id === item.id)?.index ?? 0;
  const selected = item.requires ?? [];
  const blocked = storyDependents(catalog, item.id);
  const available = catalog.filter(row => row.index <= current && !blocked.has(row.item.id));
  const unavailable = selected.filter(id => !available.some(row => row.item.id === id));
  const visible = available.filter(row => row.item.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <fieldset className={styles.picker}>
    <legend>Состав комплекта · {selected.length - unavailable.length}</legend>
    <p className="builder-muted">Нужны хотя бы два предмета с этого или предыдущих этапов. Экипаж получит награду автоматически.</p>
    {unavailable.map(id => <label key={id} className="builder-check builder-code-error">
      <input type="checkbox" checked onChange={() => onChange(selected.filter(value => value !== id))} />
      {catalog.find(row => row.item.id === id)?.item.title || "Удалённый предмет"} · убери из комплекта
    </label>)}
    {available.length < 2 && <p className="builder-muted">Сначала добавь недостающие предметы отдельно.</p>}
    {available.length > 8 && <input type="search" aria-label="Найти предмет по названию" placeholder="Поиск по названию"
      value={query} onChange={event => setQuery(event.target.value)} />}
    {!visible.length && query && <p className="builder-muted">Нет совпадений</p>}
    {visible.map(({ item: part, index }) => <label className="builder-check" key={part.id}>
      <input type="checkbox" checked={selected.includes(part.id)} onChange={event =>
        onChange(event.target.checked ? [...selected, part.id] : selected.filter(id => id !== part.id))} />
      <span>{part.title.trim() || "Без названия"} <small>· Этап {index + 1}</small></span>
    </label>)}
  </fieldset>;
}

type Props = {
  stage: BuilderStage; catalog: Catalog; issues: BuilderIssue[]; used: Set<string>; draft: string; readOnly: boolean;
  update: (story?: StoryItem[]) => void;
  changeMedia: (id: string, media?: BuilderMediaAsset) => void;
  setUploadBusy: (key: string, active: boolean) => void;
  setUploadError: (key: string, active: boolean) => void;
};

export function StoryEditor({ stage, catalog, issues, used, draft, readOnly, update, changeMedia, setUploadBusy, setUploadError }: Props) {
  const [removing, setRemoving] = useState<string>();
  const items = stage.story ?? [];
  const section = `${stage.id}-stage-story`;
  if (!items.length && readOnly) return null;
  function add() {
    if (catalog.length >= maxStoryItems) return;
    const id = crypto.randomUUID();
    update([...items, { id, title: "", text: "", source: "secret", kind: "clue", code: generateBuilderCode(used, stage.codeLength) }]);
    requestAnimationFrame(() => {
      const summary = document.getElementById(`${section}-${id}`);
      const details = summary?.closest("details");
      if (!details) return;
      details.open = true;
      details.querySelector("input")?.focus({ preventScroll: true });
      summary?.scrollIntoView({ block: "start" });
    });
  }
  return <section className={styles.editor} aria-labelledby={section}>
    <div>
      <div className="builder-section-row">
        <h3 id={section} tabIndex={-1}>Инвентарь экипажа</h3>
        {!!items.length && <span className="builder-muted">На этапе · {items.length}</span>}
      </div>
      <p className="builder-muted">Предметы общие для всего экипажа. Они дополняют сюжет и не влияют на зачёт.</p>
    </div>
    {items.map((item, index) => {
      const Icon = kindIcons[item.kind] ?? Search;
      const references = catalog.filter(row => row.item.requires?.includes(item.id));
      const field = `stage-story-${item.id}`;
      const problems = issues.filter(issue => issue.step === stage.id && issue.field === field);
      function edit(patch: Partial<StoryItem>) {
        update(items.map(candidate => candidate.id === item.id ? { ...candidate, ...patch } : candidate));
      }
      return <details className={styles.item} key={item.id} data-story="">
        <summary id={`${stage.id}-${field}`}>
          <Icon size={20} aria-hidden="true" />
          <span><strong>{item.title.trim() || `Предмет №${index + 1}`}</strong>
            <small>{storyKindLabels[item.kind]} · {storySourceLabels[item.source]}
              {item.media && <Paperclip size={13} aria-label="Есть вложение" />}</small>
          </span>
          {problems.length > 0 && <AlertCircle size={16} className="builder-code-error" aria-label="Нужно проверить" />}
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div className={styles.form}>
          <label className="builder-field">Название предмета
            <input maxLength={80} value={item.title} placeholder="Архивная кассета" onChange={event => edit({ title: event.target.value })} />
          </label>
          <div className={styles.choices}>
            <SelectField className="builder-field" label="Тип" options={kindOptions} value={item.kind} disabled={readOnly}
              onValueChange={value => edit({ kind: value as StoryItem["kind"] })} />
            <SelectField className="builder-field" label="Как получить" options={sourceOptions} value={item.source} disabled={readOnly}
              onValueChange={value => edit({ source: value as StoryItem["source"],
                code: value === "secret" ? generateBuilderCode(used, stage.codeLength) : undefined,
                requires: value === "set" ? [] : undefined })} />
          </div>
          {item.source === "secret" && <div>
            <label className="builder-field">Секретный код
              <input value={item.code ?? ""} inputMode="numeric" autoComplete="off" spellCheck={false} placeholder="3–7 цифр"
                onChange={event => edit({ code: cleanBuilderCode(event.target.value) })} />
            </label>
            <p className="builder-muted">Оставь на локации от 3 до 7 цифр. Код появится в списке для печати, если включить секреты.</p>
          </div>}
          {item.source === "channel" && <p className="builder-muted">{stage.channel
            ? "После решения второго канала на этом этапе предмет достанется всему экипажу."
            : "Включи второй канал выше, чтобы выдать предмет за его решение."}</p>}
          {item.source === "set" && <SetChooser catalog={catalog} item={item} onChange={requires => edit({ requires })} />}
          <label className="builder-field">Что увидит экипаж
            <textarea maxLength={1200} rows={3} value={item.text} placeholder="На кассете остался фрагмент ночного эфира."
              onChange={event => edit({ text: event.target.value })} />
          </label>
          <BuilderMedia draft={draft} stage={stage.id} asset={item.media} slot="task" channelLabel="Файл предмета"
            jobKey={`${stage.id}/story/${item.id}`} readOnly={readOnly} change={(_, media) => changeMedia(item.id, media)}
            setBusy={setUploadBusy} setFailed={setUploadError} />
          <label className="builder-field">Реплика ШУМа при находке
            <input maxLength={240} placeholder="Необязательно" value={item.reaction ?? ""}
              onChange={event => edit({ reaction: event.target.value || undefined })} />
          </label>
          <label className="builder-field">Что откроет кнопка «Применить»
            <textarea maxLength={1200} rows={3} placeholder="Оставь пустым, чтобы скрыть кнопку" value={item.reveal ?? ""}
              onChange={event => edit({ reveal: event.target.value || undefined })} />
            <small>{item.kind === "token" ? "При применении жетон спишется один раз для всего экипажа."
              : "После применения экипаж увидит этот текст. Предмет останется в инвентаре."}</small>
          </label>
          {!!references.length && <p className="builder-muted">Входит в комплекты · {references.map(row =>
            `${row.item.title.trim() || "Без названия"} (этап ${row.index + 1})`).join(", ")}</p>}
          {!!problems.length && <div>{problems.map(issue => <p className="builder-code-error" key={issue.message}>
            {issue.message.replace(/^Этап \d+\. .*? · /, "")}</p>)}</div>}
          {!readOnly && (removing === item.id ? <div className="builder-section-row">
            <p role="alert">Удалить предмет?{references.length > 0 && " Потребуется заменить его в комплектах."}</p>
            <button type="button" className="builder-text" onClick={() => setRemoving(undefined)}>Отмена</button>
            <button type="button" className="builder-text builder-code-error" onClick={() => {
              update(items.length > 1 ? items.filter(candidate => candidate.id !== item.id) : undefined);
              setRemoving(undefined);
              document.getElementById(section)?.focus();
            }}>Удалить</button>
          </div> : <button type="button" className="builder-text builder-code-error" onClick={() => setRemoving(item.id)}>
            <Trash2 size={16} aria-hidden="true" />Удалить предмет
          </button>)}
        </div>
      </details>;
    })}
    {!readOnly && (catalog.length >= maxStoryItems ? <p className="builder-muted">В игре уже {maxStoryItems} предмета. Достигнут лимит.</p>
      : <button type="button" className="builder-secondary" onClick={add}><Plus size={17} aria-hidden="true" />Добавить предмет</button>)}
  </section>;
}
