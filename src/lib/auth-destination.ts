import { isGameId } from "./game-registration";

export function authDestination(value: unknown): string {
  if (value === "/games" || value === "/account" || value === "/team" || value === "/team/edit" || value === "/operations" || value === "/demo" || value === "/rating") return value;
  if (value === "/operations/builder" || value === "/operations/admin" || value === "/operations/admin/notifications") return value;
  if (typeof value === "string" && /^\/how-to-play(?:\/(?:start|codes|stages|results|safety))?$/.test(value)) return value;
  if (typeof value === "string" && /^\/operations\/admin\?city=[a-z0-9-]{1,63}(?:&view=(?:assign|history))?$/.test(value)) return value;
  if (typeof value === "string" && value.startsWith("/operations/admin?section=")) {
    const query = new URLSearchParams(value.slice("/operations/admin?".length));
    const section = query.get("section");
    if (section === "game_review") {
      const item = query.get("item"), step = query.get("step"), view = query.get("view"), tab = query.get("tab");
      if ((!item || isGameId(item)) && (!step || isGameId(step)) && (!view || /^(preview|stage|codes|media|history)$/.test(view)) &&
        (!tab || tab === "reviewed") && [...query.keys()].every(key => ["section", "city", "q", "page", "item", "step", "view", "tab"].includes(key))) {
        return `/operations/admin?${query}`;
      }
    }
    const item = query.get("item"), view = query.get("view");
    const validItem = !item || isGameId(item) || section === "history" && /^(city-\d+|request-[0-9a-f-]{36})$/.test(item);
    if (/^(overview|cities|players|requests|teams|games|history)$/.test(section ?? "") && validItem &&
      (!view || section === "cities" && /^(active|pending|history)$/.test(view)) &&
      [...query.keys()].every(key => ["section", "city", "q", "page", "item", "view", "state", "kind", "tab", "from", "until"].includes(key))) {
      return `/operations/admin?${query}`;
    }
  }
  if (typeof value === "string" && (/^\/account\/(edit|settings|arsenal|security|delete|password|telegram|shum|notifications)$/.test(value) || /^\/players\/[a-z0-9_]{3,24}$/.test(value))) return value;
  const draft = typeof value === "string" ? /^\/operations\/builder\/([^/]+)$/.exec(value) : null;
  if (draft && isGameId(draft[1])) return draft[0];
  const operator = typeof value === "string" ? /^\/operations\/([^/]+)(?:\/results)?$/.exec(value) : null;
  if (operator && isGameId(operator[1])) return operator[0];
  const crew = typeof value === "string" ? /^\/team\/([^/]+)$/.exec(value) : null;
  if (crew && isGameId(crew[1])) return crew[0];
  const route = typeof value === "string" ? /^\/games\/([^/]+)(?:\/(roster|room|results))?$/.exec(value) : null;
  if (value === "/games/demo") return value;
  return route && isGameId(route[1]) ? route[0] : "/games";
}

export const authDestinationCookie = "madzone-return";
export const securityEmailIntentCookie = "madzone-security-email";

export function secondFactorUrl(destination: unknown): string {
  return `/account/security?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function profileSetupUrl(destination: unknown): string {
  return `/account/setup?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function signInUrl(destination: unknown): string {
  return `/sign-in?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function emailSignInUrl(destination: unknown): string {
  return `${signInUrl(destination)}&method=email`;
}

export function authArrivalUrl(destination: string): string {
  const target = new URL(destination, "https://madzone.invalid");
  if (target.pathname === "/account/setup" || target.pathname === "/account/security" && target.searchParams.has("next")) {
    target.searchParams.set("arrival", "1");
    return target.pathname + target.search;
  }
  return `/auth/complete?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function isEntryPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/sign-in" || pathname === "/auth/recover" || pathname === "/auth/complete" || pathname === "/account/setup"
    || pathname === "/account/telegram" || pathname.startsWith("/legal/");
}
