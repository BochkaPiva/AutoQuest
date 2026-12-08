import Image from "next/image";
import Link from "next/link";

export function Brand() {
  return (
    <Link href="/games" className="brand" aria-label="MADZONE, афиша игр">
      <Image src="/brand/lockup.webp" alt="" width={166} height={20} priority />
    </Link>
  );
}
