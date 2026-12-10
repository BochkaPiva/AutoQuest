export function GamePreparation({ territory, equipment }: { territory?: string | null; equipment?: string | null }) {
  if (!territory?.trim() && !equipment?.trim()) return null;
  return <section className="game-preparation" aria-label="Подготовка к игре">
    {territory?.trim() && <div><h2>Территория игры</h2><p>{territory}</p></div>}
    {equipment?.trim() && <div><h2>Что взять с собой</h2><p>{equipment}</p></div>}
  </section>;
}
