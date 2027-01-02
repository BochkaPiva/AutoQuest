import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { avatarUrl, type PlayerPortrait, type PlayerPreviews } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { PlayerMark } from "./player-mark";
import { accents, defaultLook } from "@/lib/profile-look";
import { playerMedals } from "@/lib/player-rewards";
import art from "@/app/account/look.module.css";
import ui from "./player-card.module.css";

export function PlayerAvatar({ player, size, className }: { player: PlayerPortrait; size: number; className?: string }) {
  const src = avatarUrl(player);
  return <Image src={src} width={size} height={size} className={className} alt="" unoptimized={Boolean(player.avatarVersion)} />;
}

const medals = new Map(playerMedals.map(m => [m.id, m]));

export function PlayerCard({ player, role, badge, preview, href }: {
  player: PlayerPortrait; role?: string | null; badge?: ReactNode; preview?: PlayerPreviews[string]; href?: string | null;
}) {
  const look = preview?.look ?? defaultLook;
  const [, fill, ink] = accents[look.accent] ?? accents.lime;
  const palette = { "--look": fill, "--look-ink": `light-dark(${ink}, ${fill})` } as CSSProperties;
  const avatarVersion = preview ? preview.avatarVersion : player.avatarVersion;
  const pins = look.pins.flatMap(id => medals.get(id) ?? []).slice(0, 3);
  const props = { className: `player-row-link ${ui.card}`, style: palette, "data-player-preview": player.nickname };
  const body = <span className={ui.content}>
    <span aria-hidden="true" className={`${art.miniature} ${ui.scenery}`} data-backdrop={look.backdrop} />
    <span className={ui.portrait}>
      {avatarVersion ? <Image alt="" width={46} height={46} unoptimized
        src={avatarUrl({ nickname: player.nickname, avatarVersion }) + "&size=mini"} /> :
        <PlayerMark nickname={player.nickname} />}
    </span>
    <span className={ui.summary}>
      <span className={ui.text}>
        <strong>{playerHandle(player.nickname)}{badge}</strong>
        {role && <small>{role}</small>}
      </span>
      {!!pins.length && <span className={ui.medals}>
        {pins.map(m => <Image key={m.id} src={m.image} width={34} height={34} title={m.name}
          alt={m.name} unoptimized />)}
      </span>}
    </span>
  </span>;
  return href === null ? <span {...props}>{body}</span> :
    <Link {...props} href={href ?? `/players/${player.nickname}`} prefetch={false}>{body}</Link>;
}
