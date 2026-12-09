import { requirePlayer } from "@/lib/supabase/profile-session";
import { Guide } from "./guide";

export const metadata = { title: "Как играть" };
export const dynamic = "force-dynamic";

export default async function HowToPlay() {
  await requirePlayer("/how-to-play");
  return <Guide />;
}
