import { BackLink } from "@/components/back-link";

export function EntryBack({ href, label }: { href: string; label: string }) {
  return <BackLink href={href} label={label} />;
}
