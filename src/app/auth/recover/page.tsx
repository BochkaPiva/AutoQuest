import { BackLink } from "@/components/back-link";
import { EntryLayout } from "@/components/entry-layout";
import { RecoveryForm } from "./recovery-form";

export const metadata = { title: "Восстановление доступа", referrer: "no-referrer" as const };

export default function Recover() {
  return <EntryLayout screen="email">
    <div className="entry-top"><BackLink href="/sign-in" /></div>
    <RecoveryForm />
  </EntryLayout>;
}
