"use client";

import { SuccessToast } from "@/components/success-toast";
import { ChevronDown, Clipboard, Download, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { SelectField } from "@/components/select-field";
import { builderCodeSheet, builderCodeText, codeGroupLabel } from "@/lib/builder-code-plan";
import type { BuilderStage } from "@/lib/game-builder";

export function BuilderCodeSheet({ stages, initialStage, title, close, allowLegacy }: {
  allowLegacy: boolean;
  stages: BuilderStage[]; initialStage?: string; title: string; close: () => void;
}) {
  const [scope, setScope] = useState(initialStage ?? "all");
  const [message, setMessage] = useState("");
  const [showCopyField, setShowCopyField] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const [includeStory, setIncludeStory] = useState(false);
  const sheet = useMemo(() => builderCodeSheet(stages, includeStory, allowLegacy), [stages, includeStory, allowLegacy]);
  const hasSecrets = stages.some(stage => (scope === "all" || stage.id === scope)
    && stage.story?.some(item => item.source === "secret"));
  const items = scope === "all" ? sheet : sheet.filter(stage => stage.id === scope);
  const count = items.reduce((total, stage) => total + stage.groups.reduce((n, group) => n + group.codes.length, 0), 0);
  const text = builderCodeText(title, items);

  async function copy() {
    setMessage("");
    try {
      await navigator.clipboard.writeText(text);
      setShowCopyField(false);
      setMessage("Список скопирован");
    } catch {
      setShowCopyField(true);
      setMessage("Выдели текст и скопируй его через меню устройства.");
      requestAnimationFrame(() => { copyField.current?.focus(); copyField.current?.select(); });
    }
  }

  async function download() {
    if (preparing) return;
    setPreparing(true);
    setMessage("");
    try {
      const { makeCodePdf } = await import("./builder-code-pdf");
      const bytes = await makeCodePdf(title, items);
      const file = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      const name = `${title}${scope === "all" ? "" : ` · ${items[0]?.title ?? ""}`}`.replace(/[<>:"/\\|?*\p{Cc}]/gu, "").slice(0, 100);
      link.href = url;
      link.download = `Коды · ${name || "MADZONE"}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage("PDF готов");
    } catch {
      setMessage("Не удалось подготовить PDF. Повтори или скопируй список.");
    } finally {
      setPreparing(false);
    }
  }

  return <>
    <header className="builder-code-sheet-heading">
      <h2 id="builder-dialog-title">Список кодов</h2>
      <button type="button" className="builder-icon" aria-label="Закрыть список кодов" onClick={close}><X /></button>
    </header>
    <SelectField className="builder-field" label="Локации в списке" value={scope} fitTrigger
      options={[{ value: "all", label: "Весь маршрут" }, ...sheet.map(stage => ({
        value: stage.id, label: `${stage.position}. ${stage.title}`,
      }))]} onValueChange={value => {
        setScope(value);
        setIncludeStory(false);
        setMessage("");
        setShowCopyField(false);
      }} />
    {hasSecrets && <label className="builder-check">
      <input type="checkbox" checked={includeStory} disabled={preparing} onChange={event => {
        setIncludeStory(event.target.checked);
        setMessage("");
        setShowCopyField(false);
      }} />
      Включить секретные коды в список, копию и PDF
    </label>}
    {showCopyField ? <textarea aria-label="Текст списка кодов" className="builder-code-copy-field" ref={copyField} value={text} readOnly />
      : <section key={scope} className="builder-code-sheet-list" aria-label="Коды по локациям">
        {items.map(stage => <details key={stage.id} open={scope !== "all" || items.length === 1 || undefined}>
          <summary>
            <span className="builder-stage-name"><strong>{stage.position}. {stage.title}</strong>
              <small>{stage.groups.reduce((total, group) => total + group.codes.length, 0)} готовых
                {stage.missing > 0 && ` · осталось ${stage.missing}`}{stage.invalid > 0 && ` · ошибок ${stage.invalid}`}</small>
            </span>
            <ChevronDown aria-hidden="true" />
          </summary>
          {stage.groups.map(({ category, codes }) => <div key={category} className="builder-code-sheet-group">
            <strong>{codeGroupLabel(category)}</strong>
            <ul>{codes.map(code => <li key={code.value}><code>{code.value}</code>{code.isBonus && <small>бонус</small>}</li>)}</ul>
          </div>)}
          {!stage.groups.length && <p className="builder-muted">Готовых кодов пока нет.</p>}
        </details>)}
      </section>}
    <footer className="builder-code-sheet-actions">
      <button type="button" className="builder-secondary" disabled={!count} onClick={() => void copy()}>
        <Clipboard aria-hidden="true" />Скопировать
      </button>
      <button type="button" className="builder-primary" disabled={!count || preparing} onClick={() => void download()}>
        <Download aria-hidden="true" />{preparing ? "Готовим PDF…" : "Скачать PDF"}
      </button>
      {message === "Список скопирован" || message === "PDF готов" ?
        <SuccessToast message={message} onDismiss={() => setMessage("")} /> :
        <p className="builder-muted" role="status">{message}</p>}
    </footer>
  </>;
}
