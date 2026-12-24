import { Chess, type Color } from "chess.js";
import { annotate } from "../mentor";

type Step = { from: string; to: string; promotion?: string };

// Rebuild just the displayed line. A player reviewing the past shouldn't
// get feedback on a later move or change the active game.
export function explain(moves: Step[], color: Color) {
  if (!moves.length)
    return "Empezá por el centro. Avanzar el peón de e2 a e4 libera al alfil y a la dama.";
  const game = new Chess();
  const move = moves.map((step) => game.move(step)).at(-1)!;
  return annotate(move, color)
    .phrases.map((p) =>
      p.arrow
        ? p.text + " (" + p.arrow.from + " → " + p.arrow.to + ")"
        : p.text,
    )
    .join(" ");
}
