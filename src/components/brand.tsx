import Image from "next/image";
import Link from "next/link";

export function Brand({ linked = true }: { linked?: boolean }) {
  const mark = <Image src="/brand/lockup.webp" alt={linked ? "" : "MADZONE"} width={166} height={20} priority />;
  return linked ? <Link href="/games" className="brand" aria-label="MADZONE, афиша игр">{mark}</Link>
    : <span className="brand">{mark}</span>;
}
