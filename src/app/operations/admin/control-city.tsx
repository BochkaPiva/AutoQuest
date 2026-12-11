import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Clock3, Flag, NotebookText, UserRound } from "lucide-react";
import type { AuthorGrant, CityAdministration } from "@/lib/city-administration";
import type { CityEvent } from "./city-access";
import { StatusLabel } from "./command-desk";
import { CityDecision } from "./control-city-actions";
import { DetailLine, Notice } from "./control-details";
import { auditLabel, handle, together, when } from "./control-data";
import { controlUrl } from "./control-shell";
import { roleTerm } from "./role-fields";

export type CitySummary = {
  commander?: { id: string; nickname: string; name: string | null; date: string; expiresAt?: string | null }; zone?: string;
  authors?: AuthorGrant[];
};

export function ControlCityDetail({ city, summary, history, view, destination }: {
  city: CityAdministration["cities"][number]; summary: CitySummary; history: CityEvent[]; view?: string; destination: string;
}) {
  const common = { slug: city.slug, name: city.name, destination };
  const authors = summary.authors ?? [];
  const operators = city.games.flatMap(game => game.operators.map(nickname => ({ game, nickname })));
  const all = !view;
  const pending = view === "pending";
  const active = all || view === "active";
  return <>
    <header className="control-entity-head"><div><h2>{all ? city.name : "Назначения"}</h2>{!all && <p>{city.name}</p>}</div>
      {all && <StatusLabel state={city.admin ? "active" : "pending"} label={city.admin ? "Комендант назначен" : "Свободный город"} />}
    </header>
    {!all && <nav className="control-tabs" aria-label="Назначения города">{[["active", "Действующие"], ["pending", `Ожидают · ${city.pending ? 1 : 0}`], ["history", "Журнал"]].map(([tab, title]) =>
      <Link key={tab} href={controlUrl("cities", { city: city.slug, view: tab })} aria-current={tab === view ? "page" : undefined}>{title}</Link>)}</nav>}
    {active && <section className="control-detail-group"><h3>Комендант</h3>{city.admin ? <div className="control-role-row">
      <DetailLine icon={UserRound} title={`@${city.admin}`} sub={together(summary.commander?.name, roleTerm(summary.commander?.expiresAt))}
        href={summary.commander?.id ? controlUrl("players", { item: summary.commander.id }) : undefined} />
      <div className="control-role-actions">
        <CityDecision {...common} request={randomUUID()} action="invite" player={city.admin}
          expiresAt={summary.commander?.expiresAt} label="Изменить срок" adjustTerm />
        {summary.commander?.nickname === city.admin && <CityDecision key={`${summary.commander.id}/${summary.commander.date}`}
          {...common} request={randomUUID()} action="revoke_admin" player={city.admin} assignment={summary.commander} label="Отозвать права" />}
      </div>
    </div> : <><Notice title="Нет назначения">Владелец может принять управление свободным городом.</Notice>
      {!city.pending && <div className="control-actions"><CityDecision {...common} request={randomUUID()} action="appoint_self" label="Назначить себя" />
        <CityDecision {...common} request={randomUUID()} action="invite" label="Назначить игрока" /></div>}
    </>}</section>}
    {(all || pending) && <section className="control-detail-group"><div className="control-section-head"><h3>Ожидающие назначения</h3>
      {all && city.pending && <Link href={controlUrl("cities", { city: city.slug, view: "pending" })}>Все</Link>}</div>
      {city.pending ? <><DetailLine icon={Clock3} title={`@${city.pending}`} sub="Комендант · приглашение отправлено">
        <StatusLabel state="pending" label="Ожидает принятия" /></DetailLine>
        {pending && <><Notice title="Приглашение отправлено">Права вступят в силу после принятия и подтверждения 2FA.</Notice>
          <CityDecision {...common} request={randomUUID()} action="cancel_invite" label="Отменить приглашение" /></>}
      </> : <p className="control-muted">Нет ожидающих приглашений.</p>}</section>}
    {active && <><section className="control-detail-group"><div className="control-section-head"><h3>Организаторы</h3>
      <CityDecision {...common} request={randomUUID()} action="grant_author" label="+ Назначить" /></div>
      {authors.length ? authors.map(author => <div key={author.id} className="control-role-row"><DetailLine icon={UserRound} title={`@${author.nickname}`}
        sub={together(author.remaining === null ? "Без лимита" : `Осталось игр ${author.remaining}`, roleTerm(author.expiresAt))}
        href={controlUrl("players", { item: author.id })} />
        <div className="control-role-actions">
          <CityDecision {...common} request={randomUUID()} action="grant_author" player={author.nickname}
            limit={author.remaining} expiresAt={author.expiresAt} label="Изменить" />
          <CityDecision {...common} request={randomUUID()} action="revoke_author" player={author.nickname} label="Отозвать" />
        </div></div>)
        : <p className="control-muted">Нет назначенных организаторов.</p>}
    </section><section className="control-detail-group"><div className="control-section-head"><h3>Диспетчеры</h3>
      {city.games.length > 0 && <CityDecision {...common} request={randomUUID()} action="grant_operator" label="+ Допуск" games={city.games} />}</div>
      {operators.length ? operators.map(({ game, nickname }) => <div key={`${game.id}/${nickname}`} className="control-role-row">
        <DetailLine icon={Flag} title={`@${nickname}`} sub={game.title} href={controlUrl("games", { item: game.id })} />
        <div className="control-role-actions">
          <CityDecision {...common} request={randomUUID()} action="revoke_operator" player={nickname} game={game.id} label="Отозвать" />
        </div></div>)
        : <p className="control-muted">Нет назначенных диспетчеров.</p>}
    </section></>}
    {(all || view === "history") && <section className="control-detail-group"><div className="control-section-head"><h3>Журнал назначений</h3>
      <Link href={controlUrl("history", { city: city.slug, kind: "access" })}>Все →</Link></div>
      {history.length ? history.slice(0, all ? 1 : 25).map(event => <DetailLine key={event.id} icon={NotebookText} title={auditLabel(event.action)}
        sub={together(handle(event.actor), handle(event.player))}>{when(event.at, summary.zone, "date")}</DetailLine>)
        : <p className="control-muted">Записей пока нет.</p>}
    </section>}
  </>;
}
