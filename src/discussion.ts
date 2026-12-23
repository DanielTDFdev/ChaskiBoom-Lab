import { Chess, type Move, type PieceSymbol } from "chess.js";
import { names, result } from "./chess.ts";
import type { Analysis } from "./engine.ts";

const alias: Record<string, PieceSymbol> = {
  rey: "k",
  dama: "q",
  reina: "q",
  torre: "r",
  alfil: "b",
  caballo: "n",
  peon: "p",
};
const article = (p: PieceSymbol) =>
  (p === "q" || p === "r" ? "la " : "el ") + names[p];
export function captureOf(move: Move, reply: Move) {
  return (
    !!reply.captured &&
    (reply.isEnPassant() ? reply.to[0] + reply.from[1] : reply.to) === move.to
  );
}
export function directCapture(game: Chess) {
  const last = game.history({ verbose: true }).at(-1)!;
  const options = game
    .moves({ verbose: true })
    .filter((r) => captureOf(last, r));
  return options.find((m) => m.piece === "q") ?? options[0];
}
export function interpretation(
  game: Chess,
  text: string,
): { move?: string; error?: string } {
  const query = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const pieces = (
    query.match(/\b(reina|dama|rey|torre|alfil|caballo|peon)\b/g) ?? []
  ).map((p) => alias[p]);
  const last = game.history({ verbose: true }).at(-1)!;
  if (
    pieces.length === 2 &&
    /\bcon (?:la |el |su |una? |mi )?\w+\W*$/.test(query)
  )
    pieces.reverse();
  const capture =
    /\b(come|comer|comerse|comiera|comen|comio|captur\w*|tom\w*|lleva|saca)\b/.test(
      query,
    );
  if (!capture || pieces.length > 2 || /\b(no|nunca|sin)\b/.test(query))
    return {
      error:
        "Puedo comprobar capturas. Decime qué pieza captura a cuál o hacé la jugada en el tablero.",
    };
  const options = game
    .moves({ verbose: true })
    .filter(
      (m) =>
        m.captured &&
        (pieces.length === 2
          ? m.piece === pieces[0] && m.captured === pieces[1]
          : captureOf(last, m) &&
            (!pieces.length ||
              pieces[0] === m.piece ||
              pieces[0] === m.captured)),
    );
  if (options.length === 1) return { move: options[0].lan };
  if (!options.length)
    return {
      error:
        "No encuentro esa captura entre las jugadas legales. Tocá la pieza de tu oponente para ver adónde puede ir.",
    };
  return {
    error:
      "Hay varias capturas posibles. Mostrame cuál querés probar en el tablero.",
  };
}
export function observation(game: Chess) {
  const history = game.history({ verbose: true });
  const reply = history.at(-1)!;
  const ours = history.at(-2)!;
  const ending = result(game);
  if (ending) return ending;
  if (!reply.captured)
    return (
      "Tu oponente puede mover " +
      article(reply.piece) +
      " así." +
      (game.inCheck() ? " Tu rey queda en jaque." : "")
    );
  const takeBack = game
    .moves({ verbose: true })
    .some((m) => captureOf(reply, m));
  const trade =
    captureOf(ours, reply) &&
    ours.captured &&
    ours.captured === "p" &&
    reply.captured !== "p";
  return (
    "Sí, su " +
    names[reply.piece] +
    " puede capturar tu " +
    names[reply.captured] +
    ". " +
    (takeBack
      ? "Podés capturar esa pieza en tu turno."
      : "No podés capturar su " +
        names[reply.piece] +
        " de inmediato." +
        (trade
          ? " Por ahora, diste tu " + names[reply.captured] + " por un peón."
          : ""))
  );
}

type Search = (fen: string) => Promise<Analysis>;
export type Verdict = { text: string; follow?: string; alternative?: string };
export async function compare(
  original: Chess,
  example: Chess,
  challenge: Chess,
  search: Search,
): Promise<Verdict> {
  const end = result(challenge);
  if (end) return { text: "" };
  const next = await search(challenge.fen());
  const follow = new Chess(challenge.fen()).move(next.best);
  const sign = original.turn() === "w" ? 1 : -1;
  const same = challenge.fen() === example.fen();
  const reference = same
    ? next
    : result(example)
      ? undefined
      : await search(example.fen());
  const root = await search(original.fen());
  const suggested = challenge.history({ verbose: true }).at(-2)!;
  const delta = reference ? (reference.score - next.score) * sign : undefined;
  const worse =
    (root.score - next.score) * sign >= 1 && root.best !== suggested.lan;
  const assessment = same
    ? "Esa fue la respuesta del ejemplo."
    : delta === undefined
      ? ""
      : delta >= 0.8
        ? "Bien visto. Esa respuesta nos complica más que la que te mostré."
        : delta <= -0.8
          ? "La respuesta del ejemplo nos complicaba más."
          : "Las dos respuestas dejan chances parecidas según el análisis.";
  const revision = worse
    ? "Revisé mi idea y encontré otra que me gusta más."
    : follow.san.includes("#")
      ? "Pero ahora podés dar mate."
      : follow.captured
        ? "Podés responder capturando su " + names[follow.captured] + "."
        : "Te muestro cómo seguiría desde acá.";
  return {
    text: [assessment, revision].filter(Boolean).join(" "),
    follow: follow.lan,
    alternative: worse ? root.best : undefined,
  };
}
