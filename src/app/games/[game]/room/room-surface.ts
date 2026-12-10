"use client";

import { createContext, useContext } from "react";
import { inMiniApp } from "@/lib/telegram-mini";

export const MiniRoomContext = createContext(false);

export function useRoomUrl(url: string) {
  return useContext(MiniRoomContext) ? inMiniApp(url) : url;
}
