"use client";

import { LogOut } from "lucide-react";
import { clearOfflineRoomSessions } from "@/lib/room-offline";
import { signOut } from "../actions";

export function SignOutButton() {
  return <form action={signOut} onSubmit={clearOfflineRoomSessions}>
    <button className="button secondary"><LogOut aria-hidden="true" />Выйти из аккаунта</button>
  </form>;
}
