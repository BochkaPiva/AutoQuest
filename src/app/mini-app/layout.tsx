import type { Metadata } from "next";
import { MiniBridge } from "./mini-bridge";
import "./mini-app.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Игры в Telegram",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function MiniAppLayout({ children }: { children: React.ReactNode }) {
  return <MiniBridge>{children}</MiniBridge>;
}
