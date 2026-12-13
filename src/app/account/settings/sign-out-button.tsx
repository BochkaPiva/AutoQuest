"use client";

import { LogOut } from "lucide-react";
import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { PlayerDialog } from "@/components/player-dialog";
import { clearOfflineRoomSessions } from "@/lib/room-offline";
import { signOut } from "../actions";

export function SignOutButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <div>
    <button type="button" className="player-button account-sign-out" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}><LogOut aria-hidden="true" />Выйти из аккаунта</button>
    <PlayerDialog title="Выйти из аккаунта" dialog={dialog} confirmation>
      <p>Игровые данные сохранятся. Ты сможешь войти снова.</p>
      <form className="sign-out-actions" action={signOut} onSubmit={clearOfflineRoomSessions}>
        <button type="button" className="player-button player-button-secondary" onClick={() => dialog.current?.close()}>Отмена</button>
        <ConfirmSignOut />
      </form>
    </PlayerDialog>
  </div>;
}

function ConfirmSignOut() {
  const { pending } = useFormStatus();
  return <button className="player-button account-sign-out player-button-wide" disabled={pending}>
    {pending ? "Выходим…" : "Выйти"}
  </button>;
}
