import { EntryLayout } from "@/components/entry-layout";
import { RecoveryForm } from "./recovery-form";

export const metadata = { title: "Восстановление доступа", referrer: "no-referrer" as const };

export default function Recover() {
  return <EntryLayout screen="email"><RecoveryForm /></EntryLayout>;
}
