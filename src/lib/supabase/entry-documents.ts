import "server-only";
import { serverSupabase } from "./server";

export type EntryDocumentKind = "rules" | "privacy" | "consent";
export type EntryDocument = { kind: EntryDocumentKind; version: string; title: string; body?: string };

export async function readEntryDocuments(kind?: EntryDocumentKind, client?: NonNullable<Awaited<ReturnType<typeof serverSupabase>>>) {
  const supabase = client ?? await serverSupabase();
  if (!supabase) return { documents: [] as EntryDocument[], unavailable: false };
  const { data, error } = await supabase.rpc("entry_documents", { p_kind: kind ?? null });
  return { documents: (data ?? []) as EntryDocument[], unavailable: Boolean(error) };
}
