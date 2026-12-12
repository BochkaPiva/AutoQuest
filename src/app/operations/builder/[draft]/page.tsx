import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { secondFactorUrl } from "@/lib/auth-destination";
import { isGameId } from "@/lib/game-registration";
import type { CityAdministration } from "@/lib/city-administration";
import { draftBuilderPath, type BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { BuilderEditor } from "../builder-editor";
import "../builder.css";

export const metadata = { title: "Редактор маршрута" };

export default async function GameDraft({ params }: { params: Promise<{ draft: string }> }) {
  const { draft } = await params;
  if (!isGameId(draft)) notFound();
  const { supabase, profile, userId } = await requirePlayer(draftBuilderPath(draft));
  const [{ data, error }, administration] = await Promise.all([
    supabase.rpc("game_builder_workspace", { draft }),
    supabase.rpc("city_admin_workspace"),
  ]);
  const workspace = data as BuilderWorkspace | null;
  const scenario = workspace?.draft;
  const city = workspace?.cities.find(({ slug }) => slug === scenario?.city);
  const cityAccess = administration.data as CityAdministration | null;
  if (!error && (!scenario || !city)) notFound();
  if (!scenario || !city) return <main className="frame builder" id="main">
    <Link href="/operations/builder" className="builder-back"><ArrowLeft aria-hidden="true" />Конструктор</Link>
    <p className="builder-feedback" role="alert">Не удалось открыть черновик. <Link href={draftBuilderPath(draft)}>Повторить</Link></p>
  </main>;
  const review = `/operations/admin?${new URLSearchParams({ section: "game_review", city: city.slug, item: draft })}`;
  if (scenario.reviewer) redirect(review);
  if (city.requiresMfa) return <main className="frame builder" id="main">
    <h1>Подтверди второй фактор</h1>
    <Link href={secondFactorUrl(draftBuilderPath(draft))} className="button primary">Подтвердить вход</Link>
  </main>;
  const today = new Date();
  const festive = today.getUTCMonth() === 11 || today.getUTCMonth() === 0 && today.getUTCDate() <= 8;
  const canOpenReview = cityAccess?.owner || cityAccess?.hasAdminRole &&
    cityAccess.cities.some(entry => entry.slug === city.slug && entry.admin === profile?.nickname);
  return <BuilderEditor key={`${userId}/${draft}`} scenario={scenario} city={city} player={userId} festive={festive}
    reviewPath={canOpenReview ? review : undefined}
    playerName={profile?.display_name || profile?.nickname || "Профиль"}
    canManageCities={Boolean(cityAccess?.hasAdminRole || cityAccess?.invites.length)} />;
}
