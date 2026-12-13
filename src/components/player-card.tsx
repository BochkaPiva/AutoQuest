import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { avatarUrl, type PlayerPortrait } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { PlayerMark } from "./player-mark";

export function PlayerAvatar({ player, size, className }: { player: PlayerPortrait; size: number; className?: string }) {
  const src = avatarUrl(player);
  return <Image src={src} width={size} height={size} className={className} alt="" unoptimized={Boolean(player.avatarVersion)} />;
}

export function PlayerCard({ player, role, badge }: { player: PlayerPortrait; role?: string | null; badge?: ReactNode }) {
  return <Link className="player-row-link" href={`/players/${player.nickname}`}>
    {player.avatarVersion ? <PlayerAvatar player={player} size={36} className="player-row-avatar" />
      : <PlayerMark nickname={player.nickname} />}
    <span><strong>{playerHandle(player.nickname)}{badge}</strong>{role && <small>{role}</small>}</span>
  </Link>;
}
