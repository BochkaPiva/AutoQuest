import Link from "next/link";
import { Route } from "lucide-react";
import { WorkspaceLink } from "@/components/workspace-transition";
import { SelectField } from "@/components/select-field";
import { AdminFactor } from "./admin-factor";
import type { CityAdministration } from "@/lib/city-administration";
import type { BuilderDraft } from "@/lib/game-builder";
import { isGameId } from "@/lib/game-registration";
import type { requirePlayer } from "@/lib/supabase/profile-session";
import { AddCity, type CityEvent } from "./city-access";
import { CatalogList, CityTable, EmptyState, OverviewPanel, type CatalogSection } from "./command-desk";
import { ControlCityDetail, type CitySummary } from "./control-city";
import { CrewDetail, EventDetail, GameDetail, PlayerDetail, RequestDetail } from "./control-details";
import { ControlFilters, JournalEvent, JournalFilterSheet } from "./control-interactions";
import { ReviewDetail } from "./control-review";
import { ControlMenu, ControlShell, PageHeading, controlPages, controlUrl, type ControlSection } from "./control-shell";
import { countLabel } from "@/lib/count-label";
import { eventTitle, journalDate, type Catalog, type ControlDetail, type ControlRow, type Overview } from "./control-data";

export type AdminQuery = Partial<Record<"city" | "view" | "section" | "q" | "page" | "item" | "state" | "kind" | "tab" | "from" | "until" | "step", string>>;
const size = 8;
const placeholders: Record<CatalogSection, string> = {
  players: "Поиск по нику или имени", requests: "Название или автор", teams: "Название или капитан",
  games: "Название игры", game_review: "Название или автор", history: "Поиск по журналу",
};
const detailTitles = { players: "Игрок", requests: "Заявка экипажа", teams: "Экипаж", games: "Игра", game_review: "Маршрут на проверке", history: "Событие" };
const playerStates = { active: "Активен", restricted: "Ограничен" };
const gameStates = { draft: "Черновик", pending: "На проверке", published: "Опубликована", changes_requested: "Возвращена", hidden: "Скрыта", archived: "В архиве" };
const kinds = { ranked: "Зачётная", test: "Тестовая" };
const journalKinds = { access: "Назначения и доступ", game: "Модерация игр", crew: "Заявки экипажей" };
const reviewViews = { preview: "Проверка игры", stage: "Этап маршрута", codes: "Коды этапа", media: "Материалы этапа", history: "История решений" };

function allowed(values: Record<string, string>, value?: string) {
  return value && Object.hasOwn(values, value) ? value : undefined;
}

function dateValue(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && !value.startsWith("0000")) return value;
}

function Select({ name, label, fieldLabel, value, choices }: {
  name: string; label: string; fieldLabel?: string; value?: string; choices: Record<string, string>;
}) {
  return <SelectField key={value} name={name} defaultValue={value ?? ""} label={fieldLabel} ariaLabel={fieldLabel ?? label}
    options={[{ value: "", label }, ...Object.entries(choices).map(([value, label]) => ({ value, label }))]} />;
}

function Failure({ retry, authentication = false }: { retry: string; authentication?: boolean }) {
  return <p className="form-note error" role="alert">{authentication ? "Раздел недоступен. " : "Не удалось загрузить данные. "}
    {authentication ? <AdminFactor destination={retry} /> : <Link href={retry}>Повторить</Link>}
  </p>;
}

export async function PlatformControl({ workspace, owner, query }: {
  workspace: CityAdministration; owner: Awaited<ReturnType<typeof requirePlayer>>; query: AdminQuery;
}) {
  const { supabase, profile } = owner;
  const section: ControlSection = query.section && Object.hasOwn(controlPages, query.section) ? query.section as ControlSection
    : query.city || query.view ? "cities" : "overview";
  const city = workspace.cities.some(item => item.slug === query.city) ? query.city : undefined;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const cityChoices = Object.fromEntries(workspace.cities.map(city => [city.slug, city.name]));
  const nickname = profile?.nickname ?? null;
  const [overviewResult, reviewCountResult] = await Promise.all([
    supabase.rpc("platform_directory", { section: "overview" }),
    supabase.rpc("command_catalog", { section: "game_review", state: "pending", page_size: 1 }),
  ]);
  const overview = overviewResult.data as Overview | null;
  const reviewCount = (reviewCountResult.data as Catalog | null)?.total ?? 0;
  const shell = { section, nickname, requests: overview?.requests ?? 0, reviews: reviewCount };
  if (!overview || overviewResult.error) return <ControlShell {...shell}><PageHeading title="Командование" /><Failure retry={controlUrl(section)}
    authentication={overviewResult.error?.code === "42501"} /></ControlShell>;
  if (section === "menu") return <ControlShell {...shell}><ControlMenu /></ControlShell>;

  if (section === "overview") {
    const [launches, reviews] = await Promise.all([
      supabase.rpc("command_launches", { city }),
      supabase.rpc("command_catalog", { section: "game_review", city, state: "pending", page_size: 1 }),
    ]);
    const pending = reviews.data as Catalog | null;
    const selected = overview.cities.find(entry => entry.slug === city);
    return <ControlShell {...shell}><div className="command-overview">
      <header className="command-overview-heading"><p>Рабочее пространство</p>
        <h1>Командование</h1><p>Оперативный обзор платформы</p></header>
      {launches.error || reviews.error || !pending ? <Failure retry={controlUrl(section, { city })} />
        : <OverviewPanel overview={overview} city={selected} reviewCount={pending.total} launches={launches.data as ControlRow[]}
          cityFilter={workspace.cities.length > 1 ? <ControlFilters section={section}>
            <Select name="city" label="Все города" value={city} choices={cityChoices} />
          </ControlFilters> : <small>Все города</small>} />}
    </div></ControlShell>;
  }

  if (section === "cities") {
    const cities = overview.cities.filter(item => item.name.toLocaleLowerCase("ru").includes(q.toLocaleLowerCase("ru")));
    const selected = workspace.cities.find(item => item.slug === (city ?? cities[0]?.slug));
    const back = controlUrl("cities", { q });
    const view = query.view && ["active", "pending", "history"].includes(query.view) ? query.view : undefined;
    const destination = controlUrl("cities", { city: selected?.slug, view, q });
    const [detail, history] = selected ? await Promise.all([
      supabase.rpc("command_city_summary", { city: selected.slug }), supabase.rpc("city_role_history", { city: selected.slug }),
    ]) : [null, null];
    return <ControlShell {...shell} detail={city ? { title: "Город", back: view ? controlUrl("cities", { city, q }) : back } : undefined}>
      <div className="control-catalog-heading"><PageHeading title="Города и роли" subtitle="Назначения, полномочия и допуски" action={<AddCity />} /></div>
      <div className="control-split" data-inspector={Boolean(selected)}><div className="control-list-panel">
        <ControlFilters section="cities" search={q} placeholder="Найти город" />
        {q && !cities.length ? <EmptyState>Город не найден.</EmptyState> : <CityTable cities={cities} selected={selected?.slug} fields={{ q }} />}
      </div>{selected && <aside className="control-inspector" aria-label="Карточка города">
        {!workspace.fresh && <AdminFactor destination={destination} label="Подтвердить второй фактор для изменений" />}
        {detail?.error || history?.error ? <Failure retry={destination} /> : <ControlCityDetail city={selected} summary={(detail?.data ?? {}) as CitySummary}
          history={(history?.data ?? []) as CityEvent[]} destination={destination} view={view} />}
      </aside>}</div>
    </ControlShell>;
  }

  const tabs = section === "requests" || section === "game_review";
  const tab = tabs && query.tab === "reviewed" ? "reviewed" : undefined;
  const state = tabs ? tab ?? "pending" : section === "players" ? allowed(playerStates, query.state)
    : section === "games" ? allowed(gameStates, query.state) : undefined;
  const kind = section === "games" ? allowed(kinds, query.kind) : section === "history" ? allowed(journalKinds, query.kind) : undefined;
  const from = section === "history" ? dateValue(query.from) : undefined;
  const until = section === "history" ? dateValue(query.until) : undefined;
  const page = typeof query.page === "string" && /^[1-9]\d{0,3}$/.test(query.page) ? Number(query.page) : 1;
  const filter = { section, city, search: q || undefined, state, kind, since: from, until_date: until, page_offset: (page - 1) * size, page_size: size };
  const fields = { city, q, tab, state: tabs ? undefined : state, kind, from, until };
  const back = controlUrl(section, { ...fields, page: page > 1 ? String(page) : undefined });
  const wanted = typeof query.item === "string" && (isGameId(query.item) || section === "history" && /^(city-\d+|request-[0-9a-f-]{36})$/.test(query.item)) ? query.item : undefined;
  const result = section === "history" ? await supabase.rpc("command_journal", {
    city, search: filter.search, kind, since: from, until_date: until, page_offset: filter.page_offset, page_size: size,
  }) : await supabase.rpc("command_catalog", filter);
  const data = result.data as Catalog | null;
  const first = section === "requests" || section === "teams" || section === "games" || section === "game_review";
  const itemResult = wanted && !data?.rows.some(row => row.id === wanted)
    ? section === "history" ? await supabase.rpc("command_journal", { item: wanted, page_size: 1 })
      : await supabase.rpc("command_catalog", { section, item: wanted, page_size: 1 }) : null;
  const row = wanted ? data?.rows.find(candidate => candidate.id === wanted) ?? (itemResult?.data as Catalog | null)?.rows[0] : first ? data?.rows[0] : undefined;
  const view = section === "game_review" ? allowed(reviewViews, query.view) : undefined;
  const viewTitle = view ? reviewViews[view as keyof typeof reviewViews] : detailTitles[section];
  const detailBack = view && section === "game_review" && wanted ? controlUrl(section, { ...fields, item: wanted,
    page: page > 1 ? String(page) : undefined, view: (view === "codes" || view === "media") ? "stage" : undefined, step: query.step }) : back;
  const destination = controlUrl(section, { ...fields, page: page > 1 ? String(page) : undefined, item: wanted, view, step: query.step });
  const detailId = section === "games" ? row?.gameId : row?.id;
  const [details, route] = await Promise.all([
    detailId && isGameId(detailId) && section !== "history" ? supabase.rpc("command_item", { section, item: detailId }) : null,
    row?.status === "pending" && section === "game_review" ? supabase.rpc("game_draft_review_preview", { draft: row.id }) : null,
  ]);
  const detail = (details?.data ?? {}) as ControlDetail;
  const draft = route?.data as BuilderDraft | null | undefined;
  const subtitle = section === "players" ? countLabel(data?.total ?? 0, "аккаунт", "аккаунта", "аккаунтов")
    : section === "teams" ? countLabel(data?.total ?? 0, "действующий экипаж", "действующих экипажа", "действующих экипажей")
    : tabs ? (data?.pending ? `В очереди · ${data.pending}` : "Очередь пуста")
    : section === "games" ? "Каталог запусков по всем городам" : "История административных решений";

  return <ControlShell {...shell} detail={wanted ? { title: viewTitle, back: detailBack } : undefined}>
    <div className="control-catalog-heading"><PageHeading title={controlPages[section].title} subtitle={data ? subtitle : undefined}
      action={section === "games" && <WorkspaceLink href="/operations/builder" className="control-button is-primary">
        <Route aria-hidden="true" />Конструктор игр
      </WorkspaceLink>} /></div>
    {result.error || !data ? <Failure retry={back} authentication={result.error?.code === "42501"} /> : <>
      <div className="control-catalog-filters" data-journal={section === "history"}>{tabs && <nav className="control-tabs" aria-label="Статус рассмотрения">
        <Link href={controlUrl(section, { ...fields, tab: undefined })} aria-current={!tab ? "page" : undefined}>
          {section === "requests" ? "Ожидают" : "На проверке"} · {data.pending}</Link>
        <Link href={controlUrl(section, { ...fields, tab: "reviewed" })} aria-current={tab ? "page" : undefined}>Рассмотрены · {data.reviewed}</Link>
      </nav>}
        {tabs && <nav className="control-tabs" aria-label="Очередь задач">
          <Link href={controlUrl("requests", { city })} aria-current={section === "requests" ? "page" : undefined}>Заявки экипажей</Link>
          <Link href={controlUrl("game_review", { city })} aria-current={section === "game_review" ? "page" : undefined}>Маршруты</Link>
        </nav>}
        <ControlFilters key={section} section={section} placeholder={placeholders[section]} search={q}>
          <Select name="city" label="Все города" value={city} choices={cityChoices} />
          {section === "players" && <Select name="state" label="Все статусы" value={state} choices={playerStates} />}
          {section === "games" && <><Select name="state" label="Все статусы" value={state} choices={gameStates} />
            <Select name="kind" label="Любой тип" value={kind} choices={kinds} /></>}
          {section === "history" && <><Select name="kind" label="Все действия" value={kind} choices={journalKinds} />
            <input type="date" name="from" aria-label="С даты" defaultValue={from} /><input type="date" name="until" aria-label="По дату" defaultValue={until} min={from} /></>}
        </ControlFilters>
        {section === "history" && <><JournalFilterSheet key={`${city}/${kind}/${from}/${until}`} search={q}
          count={[city, kind, from || until].filter(Boolean).length} reset={controlUrl("history", { q })}>
          <Select name="city" fieldLabel="Город" label="Все города" value={city} choices={cityChoices} />
          <Select name="kind" fieldLabel="Тип события" label="Все действия" value={kind} choices={journalKinds} />
          <div className="control-period"><label>С даты<input type="date" name="from" defaultValue={from} /></label>
            <label>По дату<input type="date" name="until" defaultValue={until} min={from} /></label></div>
        </JournalFilterSheet><p className="control-journal-period">{from && until ? `${journalDate(from)} – ${journalDate(until)}`
          : from ? `С ${journalDate(from)}` : until ? `По ${journalDate(until)}` : "Весь период"} · Омское время</p></>}</div>
      <div className="control-split" data-inspector={Boolean(row) || Boolean(wanted)} data-wide={view === "preview"} data-journal={section === "history"}>
        <div className="control-list-panel"><CatalogList section={section} selected={row?.id} data={data} fields={fields} page={page} size={size} /></div>
        {row ? <aside className="control-inspector" aria-label={viewTitle}>
          {details?.error || route?.error ? <Failure retry={destination} /> : <>
            {section === "players" && <PlayerDetail row={row} detail={detail} destination={destination}
              cities={workspace.cities} ownNickname={nickname} />}
            {section === "requests" && <RequestDetail row={row} detail={detail} destination={destination} />}
            {section === "teams" && <CrewDetail row={row} detail={detail} />}
            {section === "games" && <GameDetail row={row} detail={detail} ownNickname={nickname} destination={destination} />}
            {section === "game_review" && <ReviewDetail row={row} draft={draft} detail={detail} fields={{ ...fields, page: page > 1 ? String(page) : undefined }}
              view={view} step={query.step} destination={destination} ownDraft={Boolean(nickname && row.nickname === nickname)} />}
            {section === "history" && <JournalEvent back={back} title={eventTitle(row)}><EventDetail row={row} /></JournalEvent>}
          </>}
        </aside> : wanted && <aside className="control-inspector"><EmptyState>Запись недоступна.</EmptyState><Link href={back}>К списку</Link></aside>}
      </div>
    </>}
  </ControlShell>;
}
