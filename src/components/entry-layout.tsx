import Image from "next/image";
import type { ReactNode } from "react";

export function EntryLayout({ screen, children }: { screen: "method" | "email" | "onboarding"; children: ReactNode }) {
  return <main className="entry-surface entry-flow" id="main">
    <div className="entry-scene" aria-hidden="true">
      <Image src="/brand/lockup.webp" alt="" width={174} height={22} unoptimized />
    </div>
    <div className={`entry-column entry-${screen}`}>{children}</div>
  </main>;
}
