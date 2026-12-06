import type { Metadata } from "next";
import { DemoGame } from "./demo-game";
import { demoGameTitle } from "@/lib/demo-stages";

export const metadata: Metadata = { title: demoGameTitle };

export default function DemoPage() {
  return <main className="frame play-frame" id="main"><DemoGame /></main>;
}
