import { replay, names } from "../src/chess.ts";
import { annotate } from "../src/mentor.ts";
import { demonstrate } from "../src/demo.ts";
export const texts = new Set([
  "¿Arrancamos? Probá avanzar dos pasos el peón que está delante de tu rey.",
  "¿Y si movés el de la dama? También les abrís camino a tus piezas.",
]);
for (const name of Object.values(names)) {
  const piece = (["dama", "torre"].includes(name) ? "la " : "el ") + name;
  for (const sentence of [
    "Fijate en tu " + name + ".",
    "Moviste " + piece + ".",
    "Tu oponente movió " + piece + ".",
    "Una opción es mover tu " + name + " acá.",
  ])
    texts.add(sentence);
}
for (const [history, lines] of [
  [
    [],
    [
      "e4 e5",
      "e4 d5",
      "d4 Nf6",
      "e4 c5",
      "d4 d5",
      "Nf3 Nf6",
      "c4 e5",
      "e3 d5",
      "Nc3 d5",
      "a3 e5",
      "b3 e5",
      "g3 d5",
    ],
  ],
  [
    ["e4", "e5"],
    ["Nf3 Nc6", "Bc4 Nf6", "d4 exd4"],
  ],
  [
    ["d4", "d5"],
    ["c4 e6", "Bf4 Nf6", "Nf3 Nf6"],
  ],
  [
    ["e4", "e5", "Nf3", "Nc6"],
    ["Bb5 a6", "Bc4 Bc5"],
  ],
]) {
  for (const pair of lines) {
    const board = replay(history),
      fen = board.fen();
    const line = pair.split(" ").map((s) => {
      const m = board.move(s);
      for (const color of ["w", "b"])
        for (const p of annotate(m, color).phrases) texts.add(p.text);
      return m.lan;
    });
    for (const frame of await demonstrate(
      history,
      { fen, best: line[0], line },
      async () => line[1],
    ))
      texts.add(frame.text);
  }
}
