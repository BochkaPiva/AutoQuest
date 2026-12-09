import { randomUUID } from "node:crypto";
import Link from "next/link";
import { secondFactorUrl } from "@/lib/auth-destination";
import type { CityAdministration } from "@/lib/city-administration";
import { OperationsNavigation } from "@/components/operations-navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { AddCity, CityAccess, CityInvites, CityList, type CityEvent } from "./city-access";
import { CommandTabs, Directory, Overview, commandSections, type CommandOverview, type CommandRows, type CommandSection } from "./command-desk";
import "./city-admin.css";

export const metadata = { title: "Командование MADZONE" };
export const dynamic = "force-dynamic";
const destination = "/operations/admin";

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<{ city?: string; view?: string; section?: string; q?: string; page?: string }> }) {
  const { city, view, section, q, page } = await searchParams;
  const { supabase } = await requirePlayer(destination);
  const { data, error } = await supabase.rpc("city_admin_workspace");
  const workspace = data as CityAdministration | null;
  const current: CommandSection = workspace?.owner
    ? typeof section === "string" && Object.hasOwn(commandSections, section) ? section as CommandSection : city || view ? "cities" : "overview"
    : "cities";
  if (workspace?.owner && current !== "cities") {
    const search = typeof q === "string" ? q.slice(0, 120).trim() : "";
    const citySlug = workspace.cities.some(item => item.slug === city) ? city : undefined;
    const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Math.min(Number(page), 3334) : 1;
    const filter = { city: citySlug ?? null, search, page_offset: (pageNumber - 1) * 30 };
    const reply = current === "game_review" ? await supabase.rpc("game_review_queue", filter)
      : await supabase.rpc("platform_directory", { section: current, ...filter });
    return <main className="city-admin work-shell" id="main">
      <OperationsNavigation active="cities" title="Командование" subtitle="Настройки" back="/account/settings" />
      <header className="city-page-title"><h1>{current === "overview" ? "Командование" : commandSections[current]}</h1></header>
      <CommandTabs current={current} />
      {reply.error || reply.data === null
        ? <p className="form-note error" role="alert">Раздел недоступен. <Link href={secondFactorUrl(destination)}>Проверить второй фактор</Link></p>
        : current === "overview" ? <Overview overview={reply.data as CommandOverview} />
          : <Directory section={current} rows={reply.data as CommandRows[keyof CommandRows]} cities={workspace.cities}
            city={citySlug} search={search} page={pageNumber} />}
    </main>;
  }
  const selected = workspace?.cities.find(item => item.slug === city) ?? workspace?.cities[0];
  const detail = Boolean(city && selected?.slug === city) || workspace?.cities.length === 1 && !workspace.owner;
  const inviting = Boolean(workspace?.invites.length) && !selected;
  const history = view === "history" && selected ? await supabase.rpc("city_role_history", { city: selected.slug }) : null;
  const securityUrl = secondFactorUrl(selected && detail ? `${destination}?city=${selected.slug}` : destination);
  return <main className="city-admin work-shell" id="main" data-detail={detail} data-view={view ?? "city"} data-invitation={inviting}>
    <OperationsNavigation active="cities" title={inviting ? "Назначение" : detail ? "Города" : "Командование"}
      back={detail ? destination : "/account/settings"} subtitle={inviting ? "Командование" : detail ? "Командование" : "Профиль"} />
    <header className="city-page-title">
      <div><h1>Управление городами</h1><p>Командование MADZONE</p></div>
      {workspace?.owner && <AddCity key={selected?.slug ?? "cities"} />}
    </header>
    {workspace?.owner && <CommandTabs current="cities" />}
    {error || !workspace ? <p className="form-note error" role="alert">Управление городами недоступно.</p> :
      <>
        {Boolean(workspace.invites.length) && <CityInvites invites={workspace.invites} fresh={workspace.fresh} />}
        {workspace.hasAdminRole && !workspace.fresh &&
          <Link className="button secondary city-mfa" href={securityUrl}>Подтвердить второй фактор</Link>}
        {selected ? <div className="city-admin-layout">
          <CityList cities={workspace.cities} selected={selected.slug} />
          <CityAccess key={selected.slug} city={selected} owner={workspace.owner} view={view} request={randomUUID()}
            history={(history?.data as CityEvent[] | null) ?? null} />
        </div> : !workspace.invites.length && <p className="form-note">{workspace.hasAdminRole
          ? "Подтвердите аутентификатор, чтобы открыть свой город." : "У аккаунта нет действующего городского назначения."}</p>}
      </>}
  </main>;
}
