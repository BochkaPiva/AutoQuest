import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { WorkspaceLink } from "@/components/workspace-transition";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { canOpenDispatch, type OperatorGame } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { DispatchCatalog } from "./dispatch-catalog";
import { DispatchProblem, DispatchShell } from "./dispatch-shell";

export const metadata = { title: "Диспетчерская" };
export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const { supabase } = await requirePlayer("/operations");
  const [{ data, error }, builder] = await Promise.all([
    supabase.rpc("operator_games"),
    supabase.rpc("game_builder_workspace"),
  ]);
  const builderWorkspace = builder.data as BuilderWorkspace | null;
  const games = data as OperatorGame[] | null;
  const allowed = canOpenDispatch(games, builderWorkspace);
  const canBuild = Boolean(builderWorkspace?.cities.some(city => !city.requiresMfa));
  if (!allowed && !error && !builder.error) notFound();

  return (
    <DispatchShell builder={canBuild}>
      <header className="dispatch-catalog-header">
        <div><p className="dispatch-eyebrow">Рабочее пространство</p><h1>Диспетчерская</h1><p>Назначенные запуски</p></div>
        {canBuild && !error && Boolean(games?.length) && <WorkspaceLink className="button secondary dispatch-outline" href="/operations/builder">
          <ArrowRight size={17} />Конструктор
        </WorkspaceLink>}
      </header>
      {error || !allowed ? <DispatchProblem catalog retry="/operations" />
        : <DispatchCatalog games={games ?? []} builder={canBuild} />}
    </DispatchShell>
  );
}
