"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, CircleAlert, Flag, Focus, Maximize, Minimize, GripVertical, MapPin, Minus,
  Package, Pause, Play, Plus, Puzzle, Radio, RadioTower, TriangleAlert, Waypoints } from "lucide-react";
import type { BuilderIssue, BuilderPayload } from "@/lib/game-builder";
import { channelScript } from "@/lib/second-channel";
import { storySourceLabels } from "@/lib/story-builder";
import type { StageTab } from "./builder-flow";
import css from "./route-map.module.css";

type View = { zoom: number; expanded: string; routeOnly: boolean };
type Props = {
  payload: BuilderPayload; issues: BuilderIssue[]; uploads: string[]; busy: boolean; readOnly: boolean;
  view: View; update: (patch: Partial<View>) => void;
  open: (id: string, section: StageTab, field?: string) => void; move: (id: string, delta: number) => void;
  intro: () => void; add: () => void; preview: () => void; focusIssue: (issue: BuilderIssue) => void;
};

export default function RouteMap({ payload, issues, uploads, busy, readOnly, view, update, open, move, intro, add, preview, focusIssue }: Props) {
  const { stages } = payload;
  const { zoom, expanded, routeOnly } = view;
  const scroll = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const anchor = useRef<{ left: number; top: number } | null>(null);
  const [wide, setWide] = useState(false);
  const [drag, setDrag] = useState<number>();
  const [drop, setDrop] = useState<number>();
  const branches = !routeOnly && stages.some(s => s.channel || s.story?.length);
  const index = stages.findIndex(stage => stage.id === expanded);
  const locked = busy || readOnly;
  const stageNames = new Map(stages.flatMap((s, i) => (s.story ?? []).map(item => [item.id, i + 1] as const)));

  const center = useCallback(() => {
    const box = scroll.current;
    const target = board.current?.querySelector<HTMLElement>("[data-expanded=true]") ?? board.current;
    if (!box || !target) return;
    const rect = target.getBoundingClientRect();
    const frame = box.getBoundingClientRect();
    const visible = box.clientWidth >= (branches ? 640 : 300) * zoom / 100;
    box.scrollBy({
      left: rect.left - frame.left + ((visible && branches ? 640 : 300) * zoom / 100 - box.clientWidth) / 2,
      top: rect.top - frame.top - 28, behavior: "instant",
    });
  }, [branches, zoom]);
  useLayoutEffect(() => {
    const box = scroll.current;
    const point = anchor.current;
    if (box && point) {
      box.scrollTo(point.left * zoom / 100 - box.clientWidth / 2, point.top * zoom / 100 - box.clientHeight / 2);
      anchor.current = null;
    } else center();
  }, [zoom, center, wide]);

  useLayoutEffect(() => {
    const box = scroll.current;
    if (!box) return;
    let previous = box.clientWidth;
    const observer = new ResizeObserver(() => {
      if (previous !== box.clientWidth) { previous = box.clientWidth; center(); }
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [center]);

  function select(id: string) {
    update({ expanded: id });
    if (id) requestAnimationFrame(center);
  }

  function scale(next: number) {
    const box = scroll.current;
    if (!box || next === zoom) return;
    anchor.current = { left: (box.scrollLeft + box.clientWidth / 2) * 100 / zoom, top: (box.scrollTop + box.clientHeight / 2) * 100 / zoom };
    update({ zoom: next });
  }
  function reorder(i: number, j: number) {
    if (locked || i === j) return;
    update({ expanded: stages[i].id });
    move(stages[i].id, j - i);
    requestAnimationFrame(center);
  }
  function finishDrag() { setDrag(undefined); setDrop(undefined); }

  return <section className={css.map} aria-label="Карта сюжета" data-wide={wide}
    onKeyDown={event => { if (event.key === "Escape") setWide(false); }}>
    <div className={css.tools}>
      {!!stages.length && <select aria-label="К этапу на карте" value={index === -1 ? "" : expanded} onChange={event => select(event.target.value)}>
        <option value="">К этапу</option>
        {stages.map((s, i) => <option key={s.id} value={s.id}>{i + 1} · {s.title || "Без названия"}</option>)}
      </select>}
      <button type="button" title="Только маршрут" aria-label="Только маршрут" aria-pressed={routeOnly} onClick={() => update({ routeOnly: !routeOnly })}>
        <Waypoints /><span>Только маршрут</span></button>
      {!readOnly && <button className={css.add} id="map-add-stage" type="button" disabled={busy || stages.length >= 99} onClick={add}>
        <Plus />Добавить этап</button>}
    </div>
    <div className={css.viewport} tabIndex={0} role="region" aria-label="Полотно маршрута" ref={scroll}
      onPointerDown={e => {
        if (e.pointerType === "touch" || e.button !== 0 || (e.target as Element).closest("button,[draggable=true]")) return;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
      }}
      onPointerMove={e => {
        if (pan.current && e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.scrollTo(pan.current.x - e.clientX, pan.current.y - e.clientY);
      }}
      onLostPointerCapture={() => { pan.current = null; }}>
      <div className={css.paper} style={{ zoom: zoom / 100 }}>
        <div className={css.board} ref={board}>
          <button type="button" className={css.node} onClick={intro}>
            <RadioTower /><span><small>Вступление</small><strong>{payload.intro?.trim() || (payload.introMedia ? "Медиафайл" : payload.title || "Начало игры")}</strong></span><ChevronRight />
          </button>
          {stages.map((s, i) => {
            const number = String(i + 1).padStart(2, "0");
            const list = issues.filter(issue => issue.step === s.id);
            const failed = uploads.some(key => key.startsWith(s.id + "/"));
            const selected = index === i;
            const channel = s.channel && channelScript(s.channel);
            const riddle = !s.clockGate && (s.answers.length > 0 || s.media?.riddle || s.riddle.trim());
            const Icon = s.clockGate === "pause" ? Pause : s.clockGate ? Play : MapPin;
            const checks: [StageTab, string, RegExp][] = s.clockGate
              ? [["task", "Инструкция и код", /.*/]]
              : [["task", "Задание", /title|task/], ["point", riddle ? "Точка и загадка" : "Точка", /point|coordinates|answer|solution/],
                ["codes", "Коды · " + s.codes.length, /code/], ["completion", "Сдача", /completion|skips|penalty|surrender/],
                ["hint", "Подсказки · " + ((s.hints?.length ?? 0) + Number(!!(s.hint || s.media?.hint))), /hint/]];
            return <div key={s.id} className={css.stage} data-drop={drag !== undefined && drop === i && i !== drag ? (i < drag ? "before" : "after") : undefined}
              onDragOver={e => { if (drag !== undefined) { e.preventDefault(); setDrop(i); } }}
              onDrop={e => { if (drag !== undefined) { e.preventDefault(); reorder(drag, i); finishDrag(); } }}>
              {riddle && <button type="button" className={css.node} onClick={() => open(s.id, "point")}>
                <Puzzle /><span><small>Загадка {number}</small><strong>{s.riddle.trim() || (s.media?.riddle ? "Медиафайл" : "Добавить загадку")}</strong></span><ChevronRight />
              </button>}
              <div className={css.row}>
                <div className={css.card} data-expanded={selected} data-error={!!list.length || failed}>
                  <button type="button" className={css.node} aria-expanded={selected} onClick={() => select(selected ? "" : s.id)}>
                    <Icon /><span><small>{s.clockGate ? "Часы" : "Локация"} {number} · {s.clockGate ? (s.clockGate === "pause" ? "Пауза" : "Запуск") : "Кодов " + s.codes.length}</small>
                      <strong>{s.title || s.pointLabel || "Без названия"}</strong></span>
                    {(!!list.length || failed) && <TriangleAlert className={css.error} aria-label="Есть замечания" />}
                    <ChevronDown className={css.arrow} />
                  </button>
                  <div className={css.fold} inert={!selected} aria-hidden={!selected}><div>
                    {list.length > 0 && <button type="button" className={css.issue} onClick={() => focusIssue(list[0])}>
                      <CircleAlert />{list[0].message.replace(/^Этап \d+\. /, "")}</button>}
                    {failed && <p className={css.error}>Проверь загрузку файлов</p>}
                    {checks.map(([key, label, pattern]) => <button key={key} type="button" onClick={() => open(s.id, key)}>
                      {list.some(issue => pattern.test(issue.field)) ? <CircleAlert className={css.error} /> : <Check />}
                      {label}<ChevronRight />
                    </button>)}
                    {!s.clockGate && !routeOnly && <>
                      <button type="button" onClick={() => open(s.id, "task", s.id + "-stage-channel")}><Radio />Второй канал<ChevronRight /></button>
                      <button type="button" onClick={() => open(s.id, "task", s.id + "-stage-story")}><Package />Инвентарь<ChevronRight /></button>
                    </>}
                    {!readOnly && stages.length > 1 && <div className={css.order}>
                      <button type="button" disabled={locked || i === 0} onClick={() => reorder(i, i-1)}><ArrowUp />Выше</button>
                      <button type="button" disabled={locked || i === stages.length-1} onClick={() => reorder(i, i+1)}><ArrowDown />Ниже</button>
                    </div>}
                  </div></div>
                  {!locked && stages.length > 1 && <span className={css.grip} title="Перетащить этап" draggable
                    onDragStart={e => { e.dataTransfer.setData("text/plain", s.id); setDrag(i); }} onDragEnd={finishDrag}><GripVertical /></span>}
                </div>
                {!routeOnly && (channel || !!s.story?.length) && <div className={css.branch}>
                  {channel && <button type="button" className={css.node} onClick={() => open(s.id, "task", s.id + "-stage-channel")}>
                    <Radio /><span><small>Второй канал · {channel.required ? "Обязательный" : "По желанию"}</small>
                      <strong>{channel.roles.map(role => role.title).join(" + ") || "Роли"}</strong></span><ChevronRight /></button>}
                  {s.story?.map(item => {
                    const sources = [...new Set(item.requires?.map(id => stageNames.get(id)).filter(Boolean))];
                    return <button type="button" key={item.id} className={css.node} onClick={() => open(s.id, "task", s.id + "-stage-story-" + item.id)}>
                      <Package /><span><small>{storySourceLabels[item.source]}{sources.length > 0 && " · Этапы " + sources.join(", ")}</small>
                        <strong>{item.title || "Предмет"}</strong></span><ChevronRight /></button>;
                  })}
                </div>}
              </div>
            </div>;
          })}
          {!stages.length && !readOnly && <button type="button" className={css.empty} disabled={busy} onClick={add}><Plus />Первый этап</button>}
          <button type="button" className={css.node} onClick={preview}>
            <Flag /><span><small>Финиш</small><strong>Прогон игры</strong></span><ChevronRight />
          </button>
        </div>
      </div>
    </div>
    <div className={css.zoom}>
      <button type="button" aria-label="Уменьшить" disabled={zoom <= 40} onClick={() => scale(zoom - 20)}><Minus /></button>
      <button type="button" aria-label="Масштаб 100%" onClick={() => scale(100)}>{zoom}%</button>
      <button type="button" aria-label="Увеличить" disabled={zoom >= 160} onClick={() => scale(zoom + 20)}><Plus /></button>
      <button type="button" aria-label="К маршруту на карте" onClick={center}><Focus /></button>
      <button type="button" aria-label={wide ? "Свернуть карту" : "Развернуть карту"} onClick={() => setWide(!wide)}>
        {wide ? <Minimize /> : <Maximize />}
      </button>
    </div>
  </section>;
}
