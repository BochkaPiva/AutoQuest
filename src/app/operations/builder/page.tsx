import Link from "next/link";
import { SelectField } from "@/components/select-field";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemeControl } from "@/components/theme-control";
import { WorkspaceLink } from "@/components/workspace-transition";
import { builderCityTitle, builderStatus, draftBuilderPath, type BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { createBuilderDraft } from "./actions";
import "./builder.css";

export const metadata = { title: "Конструктор игр" };

export default async function GameBuilder({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ supabase }, query] = await Promise.all([requirePlayer("/operations/builder"), searchParams]);
  const { data, error } = await supabase.rpc("game_builder_workspace");
  const workspace = data as BuilderWorkspace | null;
  const cities = workspace?.cities ?? [];
  const drafts = workspace?.drafts ?? [];
  const canCreate = cities.filter(city => city.remaining !== 0);
  return <main className="frame builder builder-index" id="main">
    <div className="workspace-library-top">
      <Brand linked={false} />
      <div className="workspace-library-tools">
        <ThemeControl />
        <WorkspaceLink className="button primary workspace-exit" href="/games" resume><ArrowLeft aria-hidden="true" />На платформу</WorkspaceLink>
      </div>
    </div>
    <h1>Конструктор игр</h1>
    {error ? <p className="builder-feedback" role="alert">Не удалось загрузить конструктор. <Link href="/operations/builder">Обновить</Link></p>
      : cities.length === 0 ? <p className="builder-feedback">Картографу требуется допуск хотя бы к одному городу.</p>
        : <div className="builder-index-grid">
          <section aria-labelledby="builder-drafts">
            <h2 id="builder-drafts">Мои игры</h2>
            {drafts.length === 0 ? <p className="builder-muted">Здесь появятся твои черновики.</p>
              : <ul className="builder-index-list">
                {drafts.map(game => <li key={game.id}>
                  <Link href={draftBuilderPath(game.id)}>
                    <span><strong>{game.title.trim() || "Игра без названия"}</strong>
                      <small>{builderCityTitle(game.city, cities)}</small>
                      {game.reviewNote && <small>{game.reviewNote}</small>}
                    </span>
                    <span className="builder-state" data-published={game.status === "published"}>{builderStatus[game.status]}</span>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </li>)}
              </ul>}
          </section>
          <form action={createBuilderDraft} className="builder-create">
            <h2>Новая игра</h2>
            <SelectField label="Город" id="builder-city" name="city" defaultValue={canCreate[0]?.slug ?? cities[0].slug} disabled={!canCreate.length}
              options={cities.map(city => ({ value: city.slug, disabled: city.remaining === 0,
                label: `${city.name}${city.remaining == null ? "" : ` · доступно игр: ${city.remaining}`}`,
              }))} />
            {query.status && <p className="builder-feedback" role="alert">
              {query.status === "access" ? "Доступ к городу отозван." : query.status === "limit"
                ? "Допуски к новым играм уже использованы." : "Не удалось создать черновик. Повтори попытку."}</p>}
            {!canCreate.length && <p className="builder-muted">За допуском к новой игре обратись к коменданту.</p>}
            <button type="submit" className="builder-primary" disabled={!canCreate.length}><Plus aria-hidden="true" />Создать черновик</button>
          </form>
        </div>}
  </main>;
}
