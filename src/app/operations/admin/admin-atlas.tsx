"use client";

import { useRouter } from "next/navigation";
import { LocationAtlas } from "@/components/location-atlas";

export function AdminAtlas({back}:{back:string}) {
  const router = useRouter();
  return <LocationAtlas onClose={()=>router.replace(back)}/>;
}
