import type { Metadata } from "next";
import Link from "next/link";
import { GamesCatalog } from "./games-catalog";

export const metadata: Metadata = { title: "Игры" };

export default function GamesPage() {
  return <main className="frame inner games-frame" id="main">
    <header className="section-heading">
      <h1>Игры</h1>
      <Link href="/#game" className="section-guide">Как играть</Link>
    </header>
    <GamesCatalog />
  </main>;
}
