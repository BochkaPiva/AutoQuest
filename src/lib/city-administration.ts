export const cityActions = {
  invite: "Пригласить коменданта",
  appoint_self: "Назначить себя комендантом",
  cancel_invite: "Отозвать приглашение",
  revoke_admin: "Снять коменданта",
  accept: "Принять назначение",
  decline: "Отказаться",
  grant_author: "Выдать допуск на одну игру",
  revoke_author: "Отозвать доступ к конструктору",
  grant_captain: "Разрешить создать команду",
  revoke_captain: "Отозвать право создать команду",
  grant_operator: "Назначить диспетчера",
  revoke_operator: "Отозвать доступ к пульту",
} as const;

export type CityAction = keyof typeof cityActions;
export type CityAdministration = {
  owner: boolean; fresh: boolean; hasAdminRole: boolean;
  invites: { id: string; city: string; expiresAt: string }[];
  cities: {
    slug: string; name: string; admin: string | null; pending: string | null;
    authors: string[]; captains: string[]; teams: string[];
    games: { id: string; title: string; operators: string[] }[];
  }[];
};
