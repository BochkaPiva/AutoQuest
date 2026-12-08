import Link from "next/link";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { builderCityTitle, draftBuilderPath, type BuilderWorkspace } from "@/lib/game-builder";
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
  return <main className="frame builder builder-index" id="main">
    <Link className="builder-back" href="/operations"><ArrowLeft aria-hidden="true" />Пульт организатора</Link>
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
                      <small>{builderCityTitle(game.city, cities)}</small></span>
                    <span className="builder-state" data-published={game.status === "published"}>{game.status === "published" ? "Опубликована" : "Черновик"}</span>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </li>)}
              </ul>}
          </section>
          <form action={createBuilderDraft} className="builder-create">
            <h2>Новая игра</h2>
            <label htmlFor="builder-city">Город</label>
            <select id="builder-city" name="city" defaultValue={cities[0].slug}>
              {cities.map(city => <option key={city.slug} value={city.slug}>{city.name}</option>)}
            </select>
            {query.status && <p className="builder-feedback" role="alert">
              {query.status === "access" ? "Доступ к городу отозван." : "Не удалось создать черновик. Повтори попытку."}</p>}
            <button type="submit" className="builder-primary"><Plus aria-hidden="true" />Создать черновик</button>
          </form>
        </div>}
  </main>;
}
