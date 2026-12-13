export const noticeAudiences = {
  platform: { label: "Все города", description: "Игроки с готовым профилем, у которых включены анонсы." },
  city: { label: "Игроки города", description: "Игроки с этим домашним городом и включёнными анонсами." },
  game_roster: { label: "Стартовый состав", description: "Подтверждённые участники и гости выбранной игры." },
  game_active: { label: "Продолжают игру", description: "Утверждённые составы, которые ещё проходят маршрут. Включая игру на паузе." },
  game_finished: { label: "Закончили маршрут", description: "Утверждённые составы экипажей, уже завершивших прохождение." },
} as const;

export type NoticeScope = keyof typeof noticeAudiences;
export type NoticeChannel = "editorial" | "push" | "telegram";
export type NoticePreferences = { editorial: boolean; push: boolean; telegram: boolean; telegramConnected: boolean };
export type NoticeCounts = { inbox: number; push: number; telegram: number; deferred: number };
export type PlayerNotice = {
  id: string; receiptId?: string; title: string; body: string; path: string; sentAt: string; read: boolean;
  scope: NoticeScope | "game_review";
  event?: "submitted" | "resubmitted" | "changes_requested" | "approved" | "rejected";
};
export type CommandNoticeWorkspace = {
  owner: boolean; fresh: boolean; cities: { slug: string; name: string }[];
  games: { id: string; title: string; city: string; startsAt: string; phase: string | null }[];
  history: { id: string; title: string; scope: NoticeScope; city?: string; game?: string; sentAt: string;
    counts: NoticeCounts; delivery: Partial<Record<string, number>> }[];
};

export const commandNotificationsPath = "/operations/admin/notifications";
