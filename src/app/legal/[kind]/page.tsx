import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { readEntryDocuments } from "@/lib/supabase/entry-documents";

export default async function LegalDocument({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "rules" && kind !== "privacy" && kind !== "consent") notFound();
  const { documents } = await readEntryDocuments(kind);
  const entry = documents[0];

  return <main className="entry-surface" id="main">
    <article className="entry-legal">
      <BackLink href="/" parents={["/account/delete", "/sign-in"]} />
      {entry?.body ? <>
        <h1>{entry.title}</h1>
        <p className="entry-lead">Версия {entry.version}</p>
        <div className="entry-legal-copy">{entry.body}</div>
      </> : <h1>Документ пока недоступен</h1>}
    </article>
  </main>;
}
