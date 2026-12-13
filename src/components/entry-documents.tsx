import Link from "next/link";
import { readEntryDocuments } from "@/lib/supabase/entry-documents";

export async function EntryDocuments({ from }: { from?: "login" | "signup" | "recover" | "email" | "sign-in" }) {
  const { documents } = await readEntryDocuments();
  const published = documents.filter(({ kind }) => kind !== "consent");
  if (!published.length) return null;
  return <nav className="entry-documents" aria-label="Документы MADZONE">
    {published.map(({ kind, title }) => <Link key={kind} href={`/legal/${kind}${from ? "?from=" + from : ""}`}>{title}</Link>)}
  </nav>;
}
