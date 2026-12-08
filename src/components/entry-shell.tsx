import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function EntryBack({ href, label }: { href: string; label: string }) {
  return <Link className="entry-back" href={href} aria-label={label}>
    <ChevronLeft aria-hidden="true" /><span>{label}</span>
  </Link>;
}
