import type { ReactNode } from "react";
import Image from "next/image";
import styles from "./catalog-empty.module.css";

export function CatalogEmpty({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <div className={styles.empty}>
    <Image alt="" width={100} height={100} src={note ? "/images/shum/focused.png" : "/images/shum/waiting.png"} />
    <div role="status">
      <h3>{title}</h3>
      {note && <p>{note}</p>}
    </div>
    {children}
  </div>;
}
