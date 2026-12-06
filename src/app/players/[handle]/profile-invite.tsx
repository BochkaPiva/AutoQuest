"use client";

import { useActionState } from "react";
import { UserPlus } from "lucide-react";
import { invitePlayer } from "@/app/team/actions";

export function ProfileInvite({ nickname }: { nickname: string }) {
  const [feedback, action, pending] = useActionState(invitePlayer, {});
  return <form className="dossier-invite" action={action} aria-busy={pending}>
    <input type="hidden" name="player-nickname" value={nickname} />
    <button className="button secondary" disabled={pending || Boolean(feedback.notice)}>
      <UserPlus aria-hidden="true" />{pending ? "Отправляем…" : feedback.notice ? "Приглашение отправлено" : "Пригласить в команду"}
    </button>
    {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
  </form>;
}
