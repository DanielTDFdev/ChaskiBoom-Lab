import type { Scene } from "./demo.ts";
import { annotate, route, type Phrase } from "./mentor.ts";
import { directCapture } from "./discussion.ts";
import { names, result } from "./chess.ts";

// Keep each explanation attached to its own board position.
export function steps(phrases: Phrase[]) {
  return phrases.flatMap(({ text, arrow }) =>
    text
      .replace(
        "Ocupa el centro. ¿Ves esta casilla? También la cubre.",
        "Desde el centro también controla esta casilla.",
      )
      .split(/(?<=[.!?])\s+/)
      .map((text) => ({ text, arrow })),
  );
}

// Use the same legal positions as the spoken example. Give each consequence
// its own arrow instead of pointing at the move throughout the explanation.
export function visualScenes(frames: Scene[]): Scene[] {
  return frames.flatMap((frame) => {
    if (frame.stage !== "move" && frame.stage !== "reply") return [frame];
    const game = frame.game;
    const move = game.history({ verbose: true }).at(-1)!;
    const own = frame.stage === "move";
    const ending = result(game);
    if (ending) return [{ ...frame, text: ending }];
    const movement = own
      ? "Yo movería acá."
      : "Tu oponente podría mover " +
        (move.piece === "q" || move.piece === "r" ? "la " : "el ") +
        names[move.piece] +
        " acá.";
    const sequence = [{ ...frame, text: movement }];
    const reply = directCapture(game);
    const info = annotate(move, own ? move.color : game.turn());
    const effects = steps(info.phrases.slice(1));
    const effect =
      effects.find((p) => p.arrow?.kind === "attack") ?? effects[0];
    if (effect) sequence.push({ ...frame, ...effect });
    if (reply)
      sequence.push({
        ...frame,
        text: own
          ? "Ojo, su " +
            names[reply.piece] +
            " podría capturar tu " +
            names[move.piece] +
            "."
          : "Podés capturar esa pieza con tu " + names[reply.piece] + ".",
        arrow: route(reply.from, reply.to, "attack"),
      });
    return sequence;
  });
}
