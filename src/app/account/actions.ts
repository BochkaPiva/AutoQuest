"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { serverSupabase } from "@/lib/supabase/server";

export async function saveNickname(form: FormData) {
  const nickname = String(form.get("nickname") ?? "").trim().normalize("NFC");
  const supabase = await serverSupabase();
  if (!supabase) redirect("/sign-in");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  if (!/^[\p{L}\p{N}_ -]{3,24}$/u.test(nickname)) redirect("/account?profile=invalid");
  const { error } = await supabase.from("profiles").upsert({ id: user.id, nickname });
  if (error) redirect(error.code === "23505" ? "/account?profile=taken" : "/account?profile=unavailable");
  revalidatePath("/account");
  redirect("/account?profile=saved");
}

export async function signOut() {
  const supabase = await serverSupabase();
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
