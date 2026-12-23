import { Chess, type Color, type Move } from "chess.js";
import { annotate, route, type Arrow } from "./mentor.ts";

// Two effects can describe the same square (e.g. a center pawn under attack).
export function distinct(arrows: Arrow[]) {
  const unique = new Map<string, Arrow>();
  for (const a of arrows) {
    const key = a.from + a.to;
    if (!unique.has(key) || a.kind === "attack") unique.set(key, a);
  }
  return Array.from(unique.values());
}

export function moveGuides(m: Move, player: Color, reply?: Move) {
  const arrows = annotate(m, player).arrows;
  if (!reply) return distinct(arrows);
  // While narrating a previous move, retain only lines still valid after the reply.
  const current = new Chess(reply.after);
  return distinct(
    arrows.filter((a) => {
      if (a.kind === "own" || a.kind === "rival") return true;
      if (!current.attackers(a.to, m.color).includes(a.from)) return false;
      return a.kind !== "attack" || current.get(a.to)?.color === reply.color;
    }),
  );
}

export function opening(): Arrow[] {
  return [route("e2", "e4", "own"), route("d2", "d4", "own")];
}
