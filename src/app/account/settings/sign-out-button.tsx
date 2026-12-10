"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { PlayerDialog } from "@/components/player-dialog";
import { clearOfflineRoomSessions } from "@/lib/room-offline";
import { signOut } from "../actions";

export function SignOutButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <div>
    <button type="button" className="player-button player-button-secondary" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>Выйти из аккаунта</button>
    <PlayerDialog title="Выйти из аккаунта" dialog={dialog} confirmation>
      <p>Ты сможешь войти снова. Игровые данные сохранятся.</p>
      <form action={signOut} onSubmit={clearOfflineRoomSessions}><ConfirmSignOut /></form>
    </PlayerDialog>
  </div>;
}

function ConfirmSignOut() {
  const { pending } = useFormStatus();
  return <button className="player-button player-button-danger player-button-wide" disabled={pending}>
    {pending ? "Выходим…" : "Выйти"}
  </button>;
}
