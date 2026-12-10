"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

export function NoticeLink({ notice, ...props }: ComponentProps<typeof Link> & { notice: string }) {
  return <Link {...props} onClick={event => {
    props.onClick?.(event);
    if (!event.defaultPrevented) void fetch("/api/notifications", { method: "POST", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: notice }) }).catch(() => undefined);
  }} />;
}
