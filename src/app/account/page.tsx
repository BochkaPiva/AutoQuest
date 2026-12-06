import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Icon } from "@/components/icons";
import { PlayerMark } from "@/components/player-mark";
import { profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerHandle, playerIsReady, type PlayerCity, type PlayerStats } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { signOut } from "./actions";
import { ProfileForm } from "./profile-form";
import { TelegramPanel } from "./telegram-panel";
import { botPairCookie, type TelegramStatus } from "@/lib/telegram-connection";
import { telegramPairUrl } from "@/lib/telegram";
import { telegramBotReady } from "@/lib/telegram-server";

export const metadata: Metadata = { title: "Профиль" };
export const dynamic = "force-dynamic";

export default async function Account({ searchParams }: { searchParams: Promise<{ telegram?: string }> }) {
  const session = await playerSession();
  if (!session) redirect(signInUrl("/account"));
  if (!session.error && !playerIsReady(session.profile)) redirect(profileSetupUrl("/account"));
  const { profile, supabase } = session;
  if (!profile || session.error) {
    return <main id="main" className="frame inner"><h1>Профиль</h1>
      <p className="empty-state" role="alert">Не удалось загрузить профиль. Попробуйте обновить страницу.</p>
    </main>;
  }

  const [cityData, counters, operators, telegram, jar, query] = await Promise.all([
    supabase.rpc("game_cities"), supabase.rpc("player_stats"), supabase.rpc("operator_games"),
    supabase.rpc("player_telegram"), cookies(), searchParams,
  ]);
  const cities = (cityData.data as PlayerCity[] | null) ?? [];
  const currentCity = cities.find((item) => item.slug === profile.home_city);
  const stats = counters.error ? null : counters.data as PlayerStats | null;
  const telegramStatus = telegram.error ? null : telegram.data as TelegramStatus | null;
  const pairToken = jar.get(botPairCookie)?.value;
  return (
    <main id="main" className="frame inner player-profile">
      <header className="section-heading"><h1>Профиль</h1></header>
      <section className="profile-identity" aria-label="Игровая карточка">
        <div className="profile-identity-text">
          <PlayerMark nickname={profile.nickname} />
          <h2>{playerHandle(profile.nickname)}</h2>
          {profile.display_name && <p>{profile.display_name}</p>}
          {currentCity && <p className="profile-city"><Icon name="pin" />{currentCity.name}</p>}
        </div>
      </section>
      {stats && <dl className="profile-stats">
        <div><dt>Игры с зачётами</dt><dd>{stats.games}</dd></div>
        <div><dt>Коды</dt><dd>{stats.codes}</dd></div>
        <div><dt>Бонусы</dt><dd>{stats.bonuses}</dd></div>
      </dl>}
      {Array.isArray(operators.data) && operators.data.length > 0 && (
        <Link href="/operations" className="button secondary profile-operator"><Icon name="flag" />Пульт организатора</Link>
      )}
      <TelegramPanel key={`${telegramStatus?.state}/${telegramStatus?.label}/${telegramStatus?.expiresAt}/${query.telegram}`}
        initial={telegramStatus} available={telegramBotReady()}
        pairUrl={pairToken && telegramStatus?.state === "waiting" ? telegramPairUrl(pairToken) : null}
        allowLoginLink={process.env.TELEGRAM_LOGIN_ENABLED === "true" && process.env.TELEGRAM_IDENTITY_LINKING === "true"}
        notice={query.telegram} />
      <details className="profile-edit">
        <summary>Изменить профиль <Icon name="chevron" /></summary>
        {cities.length ? <ProfileForm profile={profile} cities={cities} />
          : <p className="form-note error" role="alert">Список городов пока недоступен.</p>}
      </details>
      <form action={signOut}><button className="text-button identity-sign-out">Выйти</button></form>
    </main>
  );
}
