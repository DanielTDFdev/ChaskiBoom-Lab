import { test } from "node:test";
import assert from "node:assert/strict";
import { replay } from "../src/chess.ts";
import { moveGuides, distinct } from "../src/guides.ts";
import { selection, route } from "../src/mentor.ts";

const line = (...moves: string[]) => replay(moves).history({ verbose: true });
test("las flechas de selección y del comentario corresponden al mismo ejemplo", () => {
  const g = replay([]);
  const option = selection(g, "e2");
  const arrows = moveGuides(line("e4")[0], "w");
  assert.deepEqual(distinct(option.arrows), arrows);
  assert.deepEqual(arrows, [
    route("e2", "e4", "own"),
    route("e4", "d5", "cover"),
    route("d1", "e2", "cover"),
    route("f1", "e2", "cover"),
  ]);
  assert.deepEqual(selection(g, "a1").arrows, []);
});
test("el ataque prevalece sobre el control y desaparece si se captura la pieza", () => {
  const [, pawn, reply] = line("e4", "d5", "exd5");
  assert.deepEqual(moveGuides(pawn, "w"), [
    route("d7", "d5", "rival"),
    route("d5", "e4", "attack"),
  ]);
  assert.deepEqual(moveGuides(pawn, "b", reply), [route("d7", "d5", "own")]);
});
test("jaque mate y enroque muestran las líneas reales", () => {
  const mate = line("f3", "e5", "g4", "Qh4#").at(-1)!;
  assert.deepEqual(moveGuides(mate, "w"), [
    route("d8", "h4", "rival"),
    route("h4", "e1", "attack"),
  ]);
  const castle = line("e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "O-O").at(-1)!;
  assert.deepEqual(moveGuides(castle, "w"), [
    route("e1", "g1", "own"),
    route("h1", "f1", "own"),
  ]);
});
