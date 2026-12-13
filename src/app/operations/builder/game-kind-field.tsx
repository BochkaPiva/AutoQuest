"use client";

import { gameKindLabels } from "@/lib/game-builder";
import type { GameKind } from "@/lib/game-registration";

export function GameKindField({ value, onChange, disabled }: {
  value?: GameKind; onChange?: (kind: GameKind) => void; disabled?: boolean;
}) {
  return <fieldset className="builder-game-kind" disabled={disabled}>
    <legend>Тип игры</legend>
    <div>
      {(["main", "prequel"] as const).map(kind => <label key={kind}>
        <input type="radio" name="gameKind" value={kind}
          {...(onChange ? { checked: (value ?? "main") === kind, onChange: () => onChange(kind) }
            : { defaultChecked: kind === "main" })} />
        <span>{gameKindLabels[kind]}</span>
      </label>)}
    </div>
    <p>Приквел знакомит экипажи с сюжетом. Обычно это одна локация с кодами за пару недель до основной игры. У приквела свои заявки и старт.</p>
  </fieldset>;
}
