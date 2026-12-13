import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Flag } from "lucide-react";
import type { BuilderDraft } from "@/lib/game-builder";
import { isGameId } from "@/lib/game-registration";
import type { requirePlayer } from "@/lib/supabase/profile-session";
import { EmptyState, StatusLabel } from "./command-desk";
import { handle, together, when, type ControlDetail, type ControlRow } from "./control-data";
import { DetailLine } from "./control-details";
import { ReviewDetail } from "./control-review";
import { PageHeading, controlUrl } from "./control-shell";
import type { AdminQuery } from "./platform-control";

const pageSize = 20;
const views = new Set(["preview", "stage", "codes", "media", "history"]);

export async function CityGameReview({ city, supabase, query, nickname }: {
  city: string; supabase: Awaited<ReturnType<typeof requirePlayer>>["supabase"]; query: AdminQuery; nickname?: string | null;
}) {
  const item = isGameId(query.item) ? query.item : undefined;
  const requestedPage = Number(query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 5000) : 1;
  const view = query.view && views.has(query.view) ? query.view : undefined;
  const tab = query.tab === "reviewed" ? "reviewed" : undefined;
  const fields = { city, tab, page: page > 1 ? String(page) : undefined };
  const sectionUrl = controlUrl("game_review", fields);
  const destination = controlUrl("game_review", { ...fields, item, view, step: query.step });
  const back = item && view
    ? controlUrl("game_review", { ...fields, item, view: view === "codes" || view === "media" ? "stage" : undefined, step: query.step })
    : item ? sectionUrl : `/operations/admin?${new URLSearchParams({ city })}`;
  const result = await supabase.rpc("city_game_review", { city, item, reviewed: Boolean(tab), page_offset: (page - 1) * pageSize });
  const data = result.data as { rows: ControlRow[]; item: ControlRow | null; history: ControlDetail["history"] } | null;
  const row = data?.item;
  const route = row?.status === "pending" ? await supabase.rpc("game_draft_review_preview", { draft: row.id }) : null;
  const draft = route?.data as BuilderDraft | null | undefined;

  return <main className="control control-city-review" id="main" data-detail={Boolean(item)}>
    <div className="control-body">
      <BackLink href={back} />
      <PageHeading title="Модерация игр" />
      {result.error || !data ? <p className="form-note error" role="alert">Не удалось открыть список маршрутов.</p> : <>
        {!item && <nav className="control-tabs" aria-label="Статус рассмотрения">
          <Link href={controlUrl("game_review", { city })} aria-current={!tab ? "page" : undefined}>На согласовании</Link>
          <Link href={controlUrl("game_review", { city, tab: "reviewed" })} aria-current={tab ? "page" : undefined}>Рассмотрены</Link>
        </nav>}
        <div className="control-split" data-inspector={Boolean(item)} data-wide={view === "preview"}>
          <div className="control-list-panel">
            {data.rows.length ? data.rows.slice(0, pageSize).map(entry => <DetailLine key={entry.id} icon={Flag}
              title={entry.name ?? "Без названия"} sub={together(handle(entry.nickname), when(entry.createdAt, entry.zone))}
              href={controlUrl("game_review", { ...fields, item: entry.id })}>
              <StatusLabel state={entry.status} label={entry.status === "pending" ? "На согласовании" : undefined} />
            </DetailLine>)
              : <EmptyState>{tab ? "Решений пока нет." : "Маршрутов на согласовании пока нет."}</EmptyState>}
            {(page > 1 || data.rows.length > pageSize) && <nav className="control-stage-nav" aria-label="Страницы списка">
              {page > 1 && <Link className="control-button" href={controlUrl("game_review", { city, tab, page: String(page - 1) })}>Предыдущая</Link>}
              {data.rows.length > pageSize && <Link className="control-button" href={controlUrl("game_review", { city, tab, page: String(page + 1) })}>Дальше</Link>}
            </nav>}
          </div>
          {item && <aside className="control-inspector" aria-label="Маршрут">
            {row && !route?.error ? <ReviewDetail row={row} draft={draft} detail={{ history: data.history }} fields={fields}
              view={view} step={query.step} destination={destination} ownDraft={Boolean(nickname && row.nickname === nickname)} />
              : <EmptyState>Маршрут недоступен.</EmptyState>}
          </aside>}
        </div>
      </>}
    </div>
  </main>;
}
