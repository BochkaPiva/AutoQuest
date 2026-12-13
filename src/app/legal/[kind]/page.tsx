import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { readEntryDocuments } from "@/lib/supabase/entry-documents";

export default async function LegalDocument({ params, searchParams }: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { kind } = await params;
  if (kind !== "rules" && kind !== "privacy" && kind !== "consent") notFound();
  const { documents } = await readEntryDocuments(kind);
  const entry = documents[0];
  // A link opened before hydration or reloaded has no in-memory navigation trail.
  const { from } = await searchParams;
  const back = typeof from === "string" && ["login", "signup", "recover", "email"].includes(from)
    ? "/sign-in?method=" + from : from === "sign-in" ? "/sign-in" : "/";

  return <main className="entry-surface" id="main">
    <article className="entry-legal">
      <BackLink href={back} parents={["/account/delete", "/sign-in"]} />
      {entry?.body ? <>
        <h1>{entry.title}</h1>
        <p className="entry-lead">Версия {entry.version}</p>
        <div className="entry-legal-copy">{entry.body}</div>
      </> : <h1>Документ пока недоступен</h1>}
    </article>
  </main>;
}
