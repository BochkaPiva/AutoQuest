import { notFound } from "next/navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { findChapter, Guide } from "../guide";

type Props = { params: Promise<{ chapter: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: findChapter((await params).chapter)?.title ?? "Как играть" };
}

export default async function ChapterPage({ params }: Props) {
  const chapter = findChapter((await params).chapter);
  if (!chapter) notFound();
  await requirePlayer(`/how-to-play/${chapter.slug}`);
  return <Guide chapter={chapter} />;
}
