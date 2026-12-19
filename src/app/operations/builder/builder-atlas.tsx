"use client";

import { Map } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { LocationAtlas } from "@/components/location-atlas";

export function BuilderAtlas(props: Omit<ComponentProps<typeof LocationAtlas>, "onClose">) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="builder-secondary" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Map aria-hidden="true" />Карта локаций
    </button>
    {open && createPortal(<LocationAtlas {...props} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
