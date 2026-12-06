export function PlayerMark({ nickname }: { nickname: string | null }) {
  const initials = nickname?.slice(0, 2).toUpperCase() ?? "–";
  return <span className="player-mark" aria-hidden="true">{initials}</span>;
}
