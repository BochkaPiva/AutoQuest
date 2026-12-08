import { redirect } from "next/navigation";
import { secondFactorUrl } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { ProfileTop } from "../profile-view";
import { PasswordChangeForm } from "./password-change-form";
import "../security/security.css";

export const metadata = { title: "Пароль" };

export default async function PasswordPage() {
  const { supabase } = await requirePlayer("/account/password");
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.nextLevel === "aal2" && data.currentLevel !== "aal2") redirect(secondFactorUrl("/account/password"));
  return <main className="dossier" id="main">
    <ProfileTop back="/account/settings" title="Пароль" />
    <div className="dossier-body"><PasswordChangeForm /></div>
  </main>;
}
