import { CircleCheck, CircleX, ClipboardCheck, Megaphone, PencilLine, Radio, UsersRound } from "lucide-react";
import type { PlayerNotice } from "@/lib/command-notifications";

const date = new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });

function source(notice?: PlayerNotice) {
  if (!notice) return { icon: UsersRound, name: "Приглашение" };
  if (notice.scope === "game_review") {
    switch (notice.event) {
      case "approved": return { icon: CircleCheck, name: "Согласование" };
      case "rejected": return { icon: CircleX, name: "Согласование" };
      case "changes_requested": return { icon: PencilLine, name: "Согласование" };
      default: return { icon: ClipboardCheck, name: "Проверка игры" };
    }
  }
  if (notice.scope === "city" || notice.scope === "platform") return { icon: Megaphone, name: "Командование" };
  return { icon: Radio, name: "Игра" };
}

export function NoticeMeta({ notice }: { notice?: PlayerNotice }) {
  const { icon: Icon, name } = source(notice);
  return <span className="notice-meta" data-unread={!notice?.read || undefined}>
    <span><Icon aria-hidden="true" />{name}{notice && !notice.read && <span className="visually-hidden">, новое</span>}</span>
    {notice && <time dateTime={notice.sentAt}>{date.format(new Date(notice.sentAt))} мск</time>}
  </span>;
}
