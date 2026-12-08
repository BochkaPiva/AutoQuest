"use server";

import sharp from "sharp";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { normalizeHandle } from "@/lib/player-identity";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { tryTelegramCityWelcome } from "@/lib/telegram-city";

export type EditFeedback = { error?: string; field?: "nickname" | "city" | "name" | "avatar" };

export async function savePlayerCard(_: EditFeedback, form: FormData): Promise<EditFeedback> {
  const { supabase, userId, profile } = await requirePlayer("/account/edit");
  const nickname = normalizeHandle(form.get("nickname"));
  const city = form.get("city");
  const rawName = form.get("display-name");
  const name = typeof rawName === "string" ? rawName.trim().normalize("NFC") : "";
  const mode = form.get("avatar-mode");
  if (!nickname) return { field: "nickname", error: "Используй 3–24 латинские буквы, цифры или знак _." };
  if (typeof city !== "string" || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(city)) return { field: "city", error: "Выбери город." };
  if ([...name].length > 40 || /[\p{Cc}]/u.test(name)) return { field: "name", error: "Укажи имя до 40 символов." };
  if (mode !== "keep" && mode !== "replace" && mode !== "remove") return { field: "avatar", error: "Выбери фото заново." };

  let photo: string | null = null;
  if (mode === "replace") {
    const file = form.get("photo");
    if (!(file instanceof File) || !file.size || file.size > 256000) return { field: "avatar", error: "Выбери другое фото." };
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const image = sharp(buffer, { limitInputPixels: 1000000 });
      if (!["jpeg", "png", "webp"].includes((await image.metadata()).format ?? "")) throw new Error();
      const bytes = await image.rotate().resize(320, 320, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
      if (bytes.length > 98304) throw new Error();
      photo = bytes.toString("base64");
    } catch { return { field: "avatar", error: "Не удалось обработать фото. Выбери другое изображение." }; }
  }
  const { error } = await supabase.rpc("edit_player_card", {
    p_handle: nickname, p_city: city, p_name: name || null, p_show_name: form.get("show-name") === "on",
    p_avatar_mode: mode, p_avatar: photo,
  });
  if (error?.code === "23505") return { field: "nickname", error: "Этот ник уже занят." };
  if (error?.code === "23503") return { field: "city", error: "Этот город больше недоступен." };
  if (error) return { error: "Изменения не сохранились. Попробуй ещё раз." };
  if (profile?.home_city !== city) after(async () => { await tryTelegramCityWelcome(userId); });
  redirect("/account?saved=1");
}
