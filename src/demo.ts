import { directCapture } from "./discussion.ts";
import type { Chess, Move, Square } from "chess.js";
import { names, reason, replay, result } from "./chess.ts";
import { annotate, route, type Arrow } from "./mentor.ts";
import type { Analysis } from "./engine.ts";

export type Scene = {
  stage:
    "focus" | "move" | "reply" | "choose" | "check" | "follow" | "alternative";
  game: Chess;
  text: string;
  mark?: Square;
  arrow?: Arrow;
};
function suggestion(moves: string[], best: string) {
  const game = replay(moves);
  const move = game.move(best);
  return { game, move };
}

function replyText(move: Move) {
  if (move.isKingsideCastle() || move.isQueensideCastle())
    return "Tu oponente podría enrocar para alejar a su rey del centro.";
  if (move.promotion)
    return (
      "Tu oponente podría convertir su peón en " + names[move.promotion] + "."
    );
  if (move.captured)
    return (
      "Tu oponente podría capturar tu " +
      names[move.captured] +
      " con su " +
      names[move.piece] +
      (move.san.includes("+") ? " y darte jaque." : ".")
    );
  const effect = annotate(move, move.color === "w" ? "b" : "w").phrases[1];
  const start = "Tu oponente podría mover su " + names[move.piece] + " acá.";
  if (effect?.arrow?.kind === "cover" && effect.arrow.from === move.to) {
    if (effect.text.includes("centro"))
      return start + " Así también pelea por el centro.";
    if (effect.text.includes("esta casilla")) return start;
  }
  return start + (effect ? " " + effect.text : "");
}

// Build disposable positions with the full history so a draw also ends the example.
export async function demonstrate(
  moves: string[],
  analysis: Analysis,
  search: (fen: string) => Promise<string>,
): Promise<Scene[]> {
  const original = replay(moves);
  if (original.fen() !== analysis.fen) throw new Error("Cambió la posición");
  const { game, move } = suggestion(moves, analysis.best);
  const ending = result(game);
  const capture = ending ? undefined : directCapture(game);
  const warning = capture
    ? " Ojo, su " +
      names[capture.piece] +
      " podría capturar tu " +
      names[capture.captured!] +
      "."
    : "";

  const frames: Scene[] = [
    {
      stage: "focus",
      game: original,
      mark: move.from,
      text: "Fijate en tu " + names[move.piece] + ".",
    },
    {
      stage: "move",
      game,
      arrow: route(move.from, move.to, "solution"),
      text:
        ending ||
        "Yo movería acá. " +
          reason(move).replace(
            " Tu oponente también podría capturar la pieza que movés.",
            "",
          ) +
          warning,
    },
  ];
  if (ending) return frames;
  const next = analysis.line[0] === move.lan && analysis.line[1];
  const response = next || (await search(game.fen()));
  const reply = replay([...moves, move.lan]);
  const counter = reply.move(response);
  frames.push({
    stage: "reply",
    game: reply,
    arrow: route(counter.from, counter.to, "rival"),
    text: result(reply) || replyText(counter),
  });
  return frames;
}
