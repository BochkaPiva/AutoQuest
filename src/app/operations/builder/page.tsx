import Link from "next/link";
import { SelectField } from "@/components/select-field";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/brand";
import { WorkspaceExit } from "@/components/workspace-exit";
import { secondFactorUrl } from "@/lib/auth-destination";
import { builderCityTitle, builderHasQuota, builderStatus, draftBuilderPath, gameKindLabels, type BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { createBuilderDraft } from "./actions";
import { BuilderAtlas } from "./builder-atlas";
import { CreateDraftButton } from "./create-draft-button";
import { GameKindField } from "./game-kind-field";
import { DraftLibrary } from "./draft-library";
import { RemoveGame } from "../remove-game";
import "./builder.css";

export const metadata = { title: "Конструктор игр" };

export default async function GameBuilder({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase }, query] = await Promise.all([requirePlayer("/operations/builder"), searchParams]);
  const { data, error } = await supabase.rpc("game_builder_workspace");
  const workspace = data as BuilderWorkspace | null;
  const cities = workspace?.cities ?? [];
  const drafts = workspace?.drafts ?? [];
  const canCreate = cities.filter(city => !city.requiresMfa && builderHasQuota(city));
  return <main className="frame builder builder-index" id="main">
    <div className="workspace-library-top">
      <Brand linked={false} />
      <WorkspaceExit />
    </div>
    <div className="builder-section-row builder-index-heading">
      <h1>Конструктор игр</h1>
      {!error && cities.some(city => !city.requiresMfa) && <BuilderAtlas />}
    </div>
    {error ? <p className="builder-feedback" role="alert">Не удалось загрузить конструктор. <Link href="/operations/builder">Обновить</Link></p>
      : cities.length === 0 ? <p className="builder-feedback">Картографу требуется допуск хотя бы к одному городу.</p>
        : <div className="builder-index-grid">
          <DraftLibrary rows={drafts.map(game => ({
            id: game.id,
            search: [game.title.trim() || "Игра без названия", builderCityTitle(game.city, cities),
              gameKindLabels[game.gameKind ?? "main"], builderStatus[game.status]].join(" "),
            content: <>
                  <Link href={draftBuilderPath(game.id)} prefetch={false}>
                    <span><strong>{game.title.trim() || "Игра без названия"}</strong>
                      <small>{builderCityTitle(game.city, cities)} · {gameKindLabels[game.gameKind ?? "main"]}</small>
                      {game.reviewNote && <small>{game.reviewNote}</small>}
                    </span>
                    <span className="builder-state" data-published={game.status === "published"}>{builderStatus[game.status]}</span>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                  {game.status !== "archived" && <RemoveGame target={game.gameId ?? game.id}
                    title={game.title.trim() || "Игра без названия"} draft={!game.gameId}/>}
            </>,
          }))} />
          <form action={createBuilderDraft} className="builder-create">
            <h2>Новая игра</h2>
            <GameKindField disabled={!canCreate.length} />
            <SelectField label="Город" id="builder-city" name="city" defaultValue={canCreate[0]?.slug ?? cities[0].slug} disabled={!canCreate.length}
              options={cities.map(city => ({ value: city.slug, disabled: city.requiresMfa || !builderHasQuota(city),
                label: `${city.name}${city.requiresMfa ? " · требуется 2FA" : city.remaining == null ? " · без лимита"
                  : ` · осталось ${city.remaining}${city.reserved ? ` · на согласовании или доработке ${city.reserved}` : ""}`}`,
              }))} />
            {query.status && <p className="builder-feedback" role="alert">
              {query.status === "access" ? "Доступ к городу отозван." : query.status === "limit"
                ? "Свободных допусков к новым играм нет." : "Не удалось создать черновик. Повтори попытку."}</p>}
            {cities.some(city => city.requiresMfa) && <Link className="builder-secondary"
              href={secondFactorUrl("/operations/builder")}>Подтвердить второй фактор</Link>}
            {!canCreate.length && cities.some(city => !city.requiresMfa) && <p className="builder-muted">Свободных допусков нет. Лимит может изменить комендант или администратор.</p>}
            <CreateDraftButton disabled={!canCreate.length} />
          </form>
        </div>}
  </main>;
}
