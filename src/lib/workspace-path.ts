export function workspaceFor(path: string) {
  if (/^\/operations\/admin(?:\/|$)/.test(path)) return "command";
  if (/^\/operations\/builder(?:\/|$)/.test(path)) return "builder";
  if (/^\/operations(?:\/|$)/.test(path)) return "dispatch";
  if (/^\/games\/[^/]+\/room$/.test(path)) return "room";
  if (path === "/account/settings") return "settings";
  if (/^\/(games|rating|team|account|players|how-to-play)(?:\/|$)/.test(path)) return "platform";
  return null;
}
