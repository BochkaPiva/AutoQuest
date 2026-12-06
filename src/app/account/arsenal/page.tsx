import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { profileBanner, type PlayerCardData } from "@/lib/player-card";
import { ProfileBanner, ProfileTop } from "../profile-view";

export const metadata = { title: "Арсенал" };

export default async function Arsenal({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [session, query] = await Promise.all([requirePlayer("/account/arsenal"), searchParams]);
  const result = await session.supabase.rpc("player_card");
  const card = result.data as PlayerCardData | null;
  const active = query.tab === "medals" || query.tab === "titles" ? query.tab : "backgrounds";
  const options = [["backgrounds", "Фоны"], ["medals", "Медали"], ["titles", "Титулы"]];
  return <main id="main" className="dossier dossier-arsenal">
    <ProfileTop back="/account" title="Арсенал" />
    <nav className="dossier-tabs" aria-label="Арсенал">
      {options.map(([value, name]) => <Link key={value} href={`/account/arsenal?tab=${value}`}
        scroll={false} aria-current={active === value ? "page" : undefined}>{name}</Link>)}
    </nav>
    {card && !result.error ? <>
      <div className="dossier-preview"><ProfileBanner data={card} preview /></div>
      <div className="dossier-body">
        {active === "backgrounds" ? <section className="dossier-section" aria-labelledby="backgrounds-title">
          <h2 id="backgrounds-title">Коллекция фонов</h2>
          <div className="dossier-collection">
            <figure className="dossier-item">
              <Image src={profileBanner} width={110} height={142} alt="" />
              <figcaption><Check aria-hidden="true" /><span className="visually-hidden">Активный фон. </span>Ночной город</figcaption>
            </figure>
          </div>
        </section> : <p className="dossier-empty">{active === "medals" ? "Пока без медалей" : "Пока без титулов"}</p>}
      </div>
    </> : <div className="dossier-body"><p className="empty-state" role="alert">Не удалось открыть коллекцию.</p></div>}
  </main>;
}
