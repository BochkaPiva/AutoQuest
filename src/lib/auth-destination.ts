import { isGameId } from "./game-registration";

export function authDestination(value: unknown): string {
  if (value === "/games" || value === "/account" || value === "/team" || value === "/operations" || value === "/demo" || value === "/rating") return value;
  if (typeof value === "string" && (/^\/account\/(edit|settings|arsenal)$/.test(value) || /^\/players\/[a-z0-9_]{3,24}$/.test(value))) return value;
  const operator = typeof value === "string" ? /^\/operations\/([^/]+)$/.exec(value) : null;
  if (operator && isGameId(operator[1])) return operator[0];
  const route = typeof value === "string" ? /^\/games\/([^/]+)(?:\/(roster|room))?$/.exec(value) : null;
  if (value === "/games/demo") return value;
  return route && isGameId(route[1]) ? route[0] : "/games";
}

export const authDestinationCookie = "madzone-return";

export function profileSetupUrl(destination: unknown): string {
  return `/account/setup?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function signInUrl(destination: unknown): string {
  return `/sign-in?${new URLSearchParams({ next: authDestination(destination) })}`;
}

export function emailSignInUrl(destination: unknown): string {
  return `${signInUrl(destination)}&method=email`;
}

export function isEntryPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/sign-in" || pathname === "/account/setup" || pathname.startsWith("/legal/");
}
