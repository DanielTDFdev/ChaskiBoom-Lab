import test from "node:test";
import assert from "node:assert/strict";
import { replay } from "../src/chess.ts";
import {
  directCapture,
  interpretation,
  observation,
  compare,
} from "../src/discussion.ts";
import { demonstrate } from "../src/demo.ts";

const opening = ["d4", "d5", "Bf4", "e6"];
const board = replay([...opening, "Bxc7"]);
test("la reina puede comerse al alfil sin que se la pueda capturar", async () => {
  const frames = await demonstrate(
    opening,
    {
      fen: replay(opening).fen(),
      best: "f4c7",
      score: 0,
      line: ["f4c7", "d8d7"],
    },
    async () => "",
  );
  assert.match(frames[1].text, /dama podría capturar tu alfil/);
  assert.equal(directCapture(board)?.lan, "d8c7");
  for (const query of [
    "¿Y si la reina se come al alfil?",
    "¿Puede la dama capturar mi alfil?",
    "¿y si lo come?",
    "¿Y si se come el alfil con la reina?",
  ])
    assert.equal(interpretation(board, query).move, "d8c7");
  const challenge = replay([...opening, "Bxc7", "Qxc7"]);
  assert.match(
    observation(challenge),
    /No podés capturar su dama.*alfil por un peón/,
  );
  const scores = [-2.1, 1, 0.3],
    best = ["e2e3", "e2e3", "e2e3"];
  const verdict = await compare(
    frames[0].game,
    frames[2].game,
    challenge,
    async (fen) => ({
      fen,
      score: scores.shift()!,
      best: best.shift()!,
      line: [],
    }),
  );
  assert.match(verdict.text, /complica más/);
  assert.equal(verdict.alternative, "e2e3");
  assert.equal(board.history().length, 5);
});
test("no inventa una captura ilegal ni decide entre varias capturas", () => {
  assert.match(
    interpretation(board, "¿Y si el rey captura el alfil?").error!,
    /legales/,
  );
  assert.ok(interpretation(board, "¿Cómo desarrollo la dama?").error);
  const ambiguous = replay(["e4", "d5", "exd5", "e6", "c4", "c6", "a3"]);
  assert.match(
    interpretation(ambiguous, "¿Si el peón come al peón?").error!,
    /varias/,
  );
});
test("una captura no implica perder la pieza sin compensación", () => {
  assert.match(
    observation(replay(["e4", "d5", "exd5", "Qxd5", "Nc3", "Qxa2"])),
    /Podés capturar esa pieza/,
  );
});
