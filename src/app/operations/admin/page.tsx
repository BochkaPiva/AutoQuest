import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Map } from "lucide-react";
import { AdminAtlas } from "./admin-atlas";
import type { CityAdministration } from "@/lib/city-administration";
import { OperationsNavigation } from "@/components/operations-navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { AddCity, CityAccess, CityInvites, CityList, type CityEvent } from "./city-access";
import { AdminFactor } from "./admin-factor";
import { CityGameReview } from "./city-game-review";
import { controlUrl } from "./control-shell";
import { PlatformControl, type AdminQuery } from "./platform-control";
import "./city-admin.css";

export const metadata = { title: "Командование MADZONE" };
export const dynamic = "force-dynamic";
const destination = "/operations/admin";

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<AdminQuery> }) {
  const query = await searchParams;
  const player = await requirePlayer(query.section === "game_review" ? controlUrl("game_review", query) : destination);
  const { city, view } = query;
  const { supabase } = player;
  const { data, error } = await supabase.rpc("city_admin_workspace");
  const workspace = data as CityAdministration | null;
  if (!error && workspace && query.section === "locations" &&
      (workspace.owner || workspace.hasAdminRole && workspace.cities.length)) {
    return <AdminAtlas back={workspace.owner ? controlUrl("menu") : destination} />;
  }
  if (workspace?.owner && !error) return <PlatformControl workspace={workspace} owner={player} query={query} />;
  if (query.section === "game_review" && city && workspace?.cities.some(item => item.slug === city)) {
    return <CityGameReview city={city} supabase={supabase} query={query} nickname={player.profile?.nickname} />;
  }
  const selected = workspace?.cities.find(item => item.slug === city) ?? workspace?.cities[0];
  const detail = Boolean(city && selected?.slug === city) || workspace?.cities.length === 1 && !workspace.owner;
  const inviting = Boolean(workspace?.invites.length) && !selected;
  const history = view === "history" && selected ? await supabase.rpc("city_role_history", { city: selected.slug }) : null;
  return <main className="city-admin work-shell" id="main" data-detail={detail} data-view={view ?? "city"} data-invitation={inviting}>
    <OperationsNavigation active="cities" title={inviting || view === "assign" ? "Назначение" : view === "history" ? "Журнал" : detail ? "Города" : "Командование"}
      back={view && selected ? `?city=${selected.slug}` : detail && workspace?.cities.length !== 1 ? destination : "/account/settings"}
      subtitle={view && selected ? selected.name : detail ? "Командование" : "Настройки"} />
    <header className="city-page-title">
      <div><h1>Управление городами</h1><p>Командование MADZONE</p></div>
      {workspace?.owner && <AddCity key={selected?.slug ?? "cities"} />}
    </header>
    {error || !workspace ? <p className="form-note error" role="alert">Управление городами недоступно.</p> :
      <>
        {Boolean(workspace.invites.length) && <CityInvites invites={workspace.invites} fresh={workspace.fresh} />}
        {workspace.hasAdminRole && !workspace.fresh &&
          <AdminFactor className="button secondary city-mfa" destination={selected && detail ? `${destination}?city=${selected.slug}` : destination} />}
        {workspace.hasAdminRole && selected && <Link className="button secondary" href="?section=locations"><Map size={19}/>База локаций</Link>}
        {selected ? <div className="city-admin-layout">
          <CityList cities={workspace.cities} selected={selected.slug} />
          <CityAccess key={`${selected.slug}/${view ?? "city"}`} city={selected} owner={workspace.owner} view={view} request={randomUUID()}
            history={(history?.data as CityEvent[] | null) ?? null} />
        </div> : !workspace.invites.length && <p className="form-note">{workspace.hasAdminRole
          ? "Подтвердите аутентификатор, чтобы открыть свой город." : "У аккаунта нет действующего городского назначения."}</p>}
      </>}
  </main>;
}
