import Link from "next/link";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { DeleteForm } from "./delete-form";
import { deletionBlockMessage } from "./messages";

export const metadata = { title: "Удаление аккаунта" };

export default async function DeleteAccountPage() {
  const { supabase } = await requirePlayer("/account/delete");
  const status = await supabase.rpc("player_account_deletion_status");
  const reason = !process.env.SUPABASE_SECRET_KEY ? "Удаление пока недоступно. Попробуй позже."
    : status.error || status.data !== "ready" ? deletionBlockMessage(status.data) : null;
  return <main className="player-page" id="main">
    <Link href="/account/security" className="back-link player-desktop-back">К безопасности</Link>
    <h1>Удаление аккаунта</h1>
    <section className="player-panel player-stack player-delete-panel">
      <p>Профиль, способы входа и подписки будут удалены. Восстановить аккаунт после этого нельзя.</p>
      <p>Утверждённые результаты экипажа могут сохраняться. Подробнее об обработке данных — в <Link href="/legal/privacy">политике конфиденциальности</Link>.</p>
      {reason ? <p role="status">{reason}</p> : <DeleteForm />}
    </section>
  </main>;
}
