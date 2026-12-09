"use client";

import { useActionState } from "react";
import { invitePlayer } from "@/app/team/actions";

export function ProfileInvite({ nickname }: { nickname: string }) {
  const [feedback, action, pending] = useActionState(invitePlayer, {});
  return <form action={action} aria-busy={pending}>
    <input type="hidden" name="player-nickname" value={nickname} />
    <button className="player-button player-button-secondary" disabled={pending || Boolean(feedback.notice)}>
      {pending ? "Отправляем…" : feedback.notice ? "Приглашение отправлено" : "Пригласить"}
    </button>
    {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
  </form>;
}
