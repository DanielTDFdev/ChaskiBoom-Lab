import test from "node:test";
import assert from "node:assert/strict";
import { replay, materialBalance } from "../src/chess.ts";
import { defenseFor } from "../src/defense.ts";
import { caution } from "../src/mentor.ts";

test("el alfil defiende la entrada de la dama y permite capturarla", () => {
  const game = replay(
    [],
    "r4rk1/pp3ppp/n1pb4/3P1qP1/8/2PPB3/PPB2P2/RN1Q1RK1 w - - 0 18",
  );
  const candidate = game.move("d4");
  const advice = caution(
    candidate,
    { best: "d5c6", fen: candidate.before, score: 0, line: [] },
    { best: "f5h3", fen: candidate.after, score: -3.1, line: [] },
    "Practicar",
  );
  assert.ok(advice);
  const plan = defenseFor(candidate, advice, "d5c6", "e3f4");
  assert.ok(plan && !plan.instead);
  assert.deepEqual(
    plan.arrows.map((a) => [a.from, a.to]),
    [
      ["e3", "f4"],
      ["f4", "h2"],
    ],
  );
  assert.match(plan.text, /flecha azul/);
  const after = replay(plan.line, candidate.before);
  assert.equal(
    after.moves().some((m) => m.endsWith("#")),
    false,
  );
  after.move("Qh2+");
  assert.equal(after.move("Bxh2").captured, "q");
  assert.equal(defenseFor(candidate, advice, "d3d4", "a2a3"), undefined);
});
test("si ya sería mate, hay que prevenirlo en la jugada anterior", () => {
  const game = replay(["f3", "e5"]);
  const candidate = game.move("g4");
  const advice = caution(
    candidate,
    { best: "e2e4", fen: candidate.before, score: 0, line: [] },
    { best: "d8h4", fen: candidate.after, score: -100, line: [] },
    "Practicar",
  );
  assert.ok(advice);
  const plan = defenseFor(candidate, advice, "e2e4");
  assert.ok(plan?.instead);
  assert.deepEqual(plan.line, ["e2e4"]);
  assert.equal(
    replay(plan.line, candidate.before)
      .moves()
      .some((s) => s.endsWith("#")),
    false,
  );
});
test("la ventaja de material incluye capturas, captura al paso y promociones", () => {
  assert.equal(materialBalance(replay([])), 0);
  assert.equal(materialBalance(replay(["e4", "d5", "exd5"])), 1);
  assert.equal(materialBalance(replay(["e4", "d5", "e5", "f5", "exf6"])), 1);
  assert.equal(
    materialBalance(replay(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6"])),
    3,
  );
  assert.equal(
    materialBalance(replay(["e4", "d5", "exd5", "Qxd5", "Nc3", "Qxd2"])),
    -1,
  );
  assert.equal(
    materialBalance(replay(["a7a8q"], "7k/P7/8/8/8/8/8/7K w - - 0 1")),
    9,
  );
});
