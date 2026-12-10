"use server";

import { revalidatePath } from "next/cache";
import { commandNoticeChannels, queueCommandNoticeDelivery } from "@/lib/command-notice-delivery";
import { commandNotificationsPath, noticeAudiences, type NoticeCounts, type NoticeScope } from "@/lib/command-notifications";
import { isGameId } from "@/lib/game-registration";
import { requirePlayer } from "@/lib/supabase/profile-session";

export type ComposerValues = { scope: NoticeScope; city: string; game: string; title: string; body: string; push: boolean; telegram: boolean };
type Result = { result: string; id?: string; counts?: NoticeCounts };

export async function previewNotice(values: ComposerValues): Promise<Result> {
  const { supabase } = await requirePlayer(commandNotificationsPath);
  if (!values || typeof values.scope !== "string" || !Object.hasOwn(noticeAudiences, values.scope)
    || typeof values.city !== "string" || values.city && !/^[a-z0-9-]{1,63}$/.test(values.city)
    || typeof values.game !== "string" || values.game && !isGameId(values.game)
    || typeof values.title !== "string" || typeof values.body !== "string" || values.title.length > 80 || values.body.length > 800
    || typeof values.push !== "boolean" || typeof values.telegram !== "boolean") return { result: "format" };
  const channels = commandNoticeChannels();
  if (values.push && !channels.push || values.telegram && !channels.telegram) return { result: "unavailable" };
  const { data, error } = await supabase.rpc("preview_command_notice", {
    p_scope: values.scope, p_city: values.city || undefined, p_game: values.game || undefined,
    p_title: values.title, p_body: values.body, p_push: values.push, p_telegram: values.telegram,
  });
  return error ? { result: error.code === "42501" ? "forbidden" : "unavailable" } : data as Result;
}

export async function sendNotice(notice: string): Promise<Result> {
  const { supabase } = await requirePlayer(commandNotificationsPath);
  if (!isGameId(notice)) return { result: "format" };
  const { data, error } = await supabase.rpc("send_command_notice", { notice });
  const response = data as Result | null;
  if (response?.result === "sent") {
    queueCommandNoticeDelivery();
    revalidatePath(commandNotificationsPath);
  }
  return error || !response ? { result: error?.code === "42501" ? "forbidden" : "unavailable" } : response;
}
