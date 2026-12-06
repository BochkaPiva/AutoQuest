import type { Metadata } from "next";
import { DemoGame } from "./demo-game";
import { demoGameTitle } from "@/lib/demo-stages";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata: Metadata = { title: demoGameTitle };
export const dynamic = "force-dynamic";

export default async function DemoPage() {
  await requirePlayer("/demo");
  return <main className="frame play-frame" id="main"><DemoGame /></main>;
}
