import test from "node:test";
import assert from "node:assert/strict";
import { replay } from "../src/chess.ts";
import { visualScenes } from "../src/visual.ts";
import { route } from "../src/mentor.ts";

test("la guía muestra cómo la dama puede tomar el alfil y no modifica la posición", () => {
  const game = replay(["d2d4", "d7d5", "c1f4", "e7e6", "f4c7"]);
  const before = game.fen();
  const pages = visualScenes([
    { stage: "move", game, text: "", arrow: route("f4", "c7", "solution") },
  ]);
  assert.deepEqual(pages.at(-1)?.arrow, route("d8", "c7", "attack"));
  assert.match(pages.at(-1)!.text, /dama podría capturar tu alfil/);
  assert.equal(game.fen(), before);
});
