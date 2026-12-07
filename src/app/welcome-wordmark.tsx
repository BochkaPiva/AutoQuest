"use client";

import Image from "next/image";
import { useState } from "react";

export function WelcomeWordmark({ variant = "wordmark" }: { variant?: "wordmark" | "lockup" }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <span className="landing-wordmark" data-variant={variant} data-loaded={loaded}>
      <span>MADZONE</span>
      <Image src={`/brand/${variant}.webp`} alt="" fill unoptimized loading={variant === "wordmark" ? "eager" : "lazy"}
        onLoad={(event) => setLoaded(event.currentTarget.naturalWidth > 0)} />
    </span>
  );
}
