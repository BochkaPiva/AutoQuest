export type ControlCity = { slug: string; name: string; admin: string | null; players: number; teams: number; games: number; requests: number };
export type Overview = { players: number; teams: number; games: number; requests: number; cities: ControlCity[] };

export type ControlRow = {
  id: string; name: string | null; status: string | null; city: string | null; citySlug?: string; zone?: string;
  nickname?: string | null; team?: string | null; teamId?: string | null; owner?: boolean; restriction?: string | null;
  avatarVersion?: string | null; hasPicture?: boolean; motto?: string | null; members?: number;
  entries?: number; gameId?: string | null; draftId?: string | null; startsAt?: string | null;
  kind?: string | null; createdAt?: string | null; reviewedAt?: string | null; reason?: string | null; reviewVersion?: number;
  actionTitle?: string; gameName?: string | null;
};
export type Catalog = { rows: ControlRow[]; total: number; pending: number; reviewed: number };
export type Decision = { action?: string; date: string | null; actor: string | null; reason: string | null };
export type ControlDetail = {
  owner?: boolean; ownerExpiresAt?: string | null;
  crewRole?: string; commands?: string[]; authors?: { name: string; remaining: number | null }[];
  operators?: { name: string; date: string; zone: string }[] | string[]; phase?: string; operator?: boolean;
  protectedPlayer?: boolean; runExists?: boolean;
  roster?: { id: string; name: string | null; nickname: string | null; role: string }[]; waiting?: number;
  captains?: { nickname: string | null; date: string }[]; decision?: Decision; history?: Decision[];
};

export const statusLabels: Record<string, string> = {
  active: "Активен", restricted: "Ограничен", draft: "Черновик", hidden: "Скрыта", pending: "На проверке",
  published: "Опубликована", archived: "В архиве", changes_requested: "Возвращена", approved: "Одобрена", rejected: "Отклонена",
};

export const auditLabels: Record<string, string> = {
  invite: "Приглашён комендант", appoint_self: "Комендант назначен", accept: "Комендант назначен", decline: "Приглашение отклонено",
  cancel_invite: "Приглашение отозвано", revoke_admin: "Права коменданта отозваны", create_city: "Город добавлен",
  grant_author: "Выдан допуск организатора", grant_one_game: "Выдан допуск на одну игру", revoke_author: "Допуск организатора отозван",
  set_author_role: "Изменены срок и лимит организатора", set_commander_term: "Назначение коменданта обновлено",
  set_platform_admin: "Назначен главный администратор", revoke_platform_admin: "Отозваны права главного администратора",
  grant_operator: "Назначен диспетчер", revoke_operator: "Допуск диспетчера отозван",
  grant_captain: "Выдан допуск капитана", revoke_captain: "Допуск капитана отозван",
  restrict_player: "Доступ ограничен", restore_player: "Доступ восстановлен", archive_game: "Игра в архиве", archive_draft: "Черновик в архиве",
  team_submitted: "Заявка экипажа подана", approved: "Заявка экипажа одобрена", rejected: "Заявка экипажа отклонена",
  game_submitted: "Маршрут отправлен на проверку", game_approved: "Игра опубликована", game_changes_requested: "Маршрут возвращён автору",
  game_rejected: "Маршрут отклонён",
};

export function auditLabel(status: string | null | undefined) {
  return status && Object.hasOwn(auditLabels, status) ? auditLabels[status] : "Административное действие";
}

export const together = (...values: (string | null | undefined)[]) => values.filter(Boolean).join(" · ");
export const handle = (nickname?: string | null) => nickname ? `@${nickname}` : undefined;

export const journalZone = "Asia/Omsk";

const journalDateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: journalZone });
export function journalDate(value?: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf()) ? journalDateFormat.format(date).replace(/\sг\.$/, "") : "Дата неизвестна";
}

export const eventTitle = (row: ControlRow) => row.actionTitle ?? auditLabel(row.status);

export function when(value?: string | null, zone = "Asia/Omsk", part: "full" | "date" | "time" = "full") {
  if (!value) return "—";
  const isLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
  const date = new Date(isLocal ? `${value}:00Z` : value);
  if (!Number.isFinite(date.valueOf())) return "—";
  const timeZone = isLocal ? "UTC" : zone || "Asia/Omsk";
  const day = () => new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone }).format(date).replace(/\.$/, "");
  const time = () => new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  return part === "date" ? day() : part === "time" ? time() : `${day()} · ${time()}`;
}
