import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isGameId } from "@/lib/game-registration";
import { draftBuilderPath, type BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { BuilderEditor } from "../builder-editor";
import "../builder.css";

export const metadata = { title: "Редактор маршрута" };

export default async function GameDraft({ params }: { params: Promise<{ draft: string }> }) {
  const { draft } = await params;
  if (!isGameId(draft)) notFound();
  const { supabase } = await requirePlayer(draftBuilderPath(draft));
  const { data, error } = await supabase.rpc("game_builder_workspace", { draft });
  const workspace = data as BuilderWorkspace | null;
  const scenario = workspace?.draft;
  const city = workspace?.cities.find(({ slug }) => slug === scenario?.city);
  if (!error && (!scenario || !city)) notFound();
  return <main className="frame builder" id="main">
    <Link href="/operations/builder" className="builder-back"><ArrowLeft aria-hidden="true" />Конструктор</Link>
    {scenario && city ? <BuilderEditor key={draft} scenario={scenario} city={city} />
      : <p className="builder-feedback" role="alert">Не удалось открыть черновик. <Link href={draftBuilderPath(draft)}>Повторить</Link></p>}
  </main>;
}
