import { Chess, type Move, type Square } from "chess.js";
import { names } from "./chess.ts";
import { route, type Advice, type Arrow } from "./mentor.ts";

export type Defense = {
  instead: boolean;
  line: string[];
  text: string;
  arrows: Arrow[];
};

function legal(fen: string, lan?: string) {
  return lan
    ? new Chess(fen).moves({ verbose: true }).find((m) => m.lan === lan)
    : undefined;
}
function losesImmediately(game: Chess) {
  return game.moves().some((s) => s.endsWith("#"));
}
function explain(
  move: Move,
  why: string,
  instead = false,
  cover?: Square,
): Defense {
  const arrows = [route(move.from, move.to, "own")];
  if (cover && cover !== move.to) arrows.push(route(move.to, cover, "cover"));
  const action = move.captured
    ? "Con tu " + names[move.piece] + " capturás su " + names[move.captured]
    : move.isKingsideCastle() || move.isQueensideCastle()
      ? "Podés enrocar"
      : "Mové tu " + names[move.piece] + " como muestra la flecha";
  return { instead, line: [move.lan], text: action + ". " + why, arrows };
}

// Test Stockfish's continuation against the exact threat shown on the board.
function answer(move: Move, advice: Advice): Defense | undefined {
  const game = new Chess(move.after);
  if (game.isCheckmate())
    return explain(move, "Con eso le das jaque mate al rival.");
  if (game.isDraw()) return explain(move, "Así la partida termina en tablas.");
  if (losesImmediately(game)) return;
  const { reply, danger } = advice;
  if (move.to === reply.to && move.captured)
    return explain(
      move,
      reply.captured
        ? "Recuperás material al capturar la pieza que te acaba de comer."
        : "Eliminás la pieza que te estaba atacando.",
    );
  if (game.inCheck())
    return explain(
      move,
      "Le das jaque. Antes de seguir con su ataque, el rival tiene que proteger a su rey.",
    );
  if (reply.san.includes("+"))
    return explain(
      move,
      move.piece === "k"
        ? "Tu rey sale de la casilla atacada."
        : "Así frenás el jaque y tu rey queda fuera de ese ataque.",
    );
  if (!danger) return;
  const threat = danger.arrows[0];
  const attacks = game.moves({ verbose: true });
  for (const { from, to } of danger.arrows) {
    if (danger.mate && from !== threat.from) continue;
    const attacker = game.get(from);
    if (!attacker || attacker.color === move.color) continue;
    const hit = attacks.find((r) => r.from === from && r.to === to);
    const name = names[attacker.type];
    if (
      !danger.mate &&
      move.from === to &&
      !game.isAttacked(move.to, reply.color)
    )
      return explain(
        move,
        "Así sacás tu " + names[move.piece] + " del ataque de su " + name + ".",
      );
    if (!hit) {
      if (danger.mate)
        return explain(
          move,
          "Su " + name + " ya no puede llegar a la casilla donde te daba mate.",
        );
      if (game.get(to)?.color === move.color)
        return explain(
          move,
          "Su " +
            name +
            " ya no puede capturar tu " +
            names[game.get(to)!.type] +
            " en esa casilla.",
        );
      continue;
    }
    const responses = new Chess(hit.after).moves({ verbose: true });
    const take =
      responses.find((r) => r.captured && r.to === to && r.from === move.to) ??
      responses.find((r) => r.captured && r.to === to);
    if (take && (danger.mate || take.from === move.to)) {
      const back =
        take.from === move.to && game.isAttacked(to, move.color)
          ? to
          : undefined;
      if (back)
        return explain(
          move,
          "Ahora protegés la casilla que señala la flecha azul. Si su " +
            name +
            " entra ahí, podés capturar" +
            (["q", "r"].includes(attacker.type) ? "la" : "lo") +
            ".",
          false,
          back,
        );
      return explain(
        move,
        "Si su " +
          name +
          " intenta dar mate, podés capturar" +
          (["q", "r"].includes(attacker.type) ? "la" : "lo") +
          " con tu " +
          names[take.piece] +
          ".",
        false,
        back,
      );
    }
    const escape = responses.find((r) => r.piece === "k");
    if (danger.mate && escape && hit.san.includes("+"))
      return explain(
        move,
        "Si su " +
          name +
          " da jaque, tu rey puede escapar" +
          (escape.to === move.from
            ? " por la casilla que acabás de liberar."
            : " a una casilla segura."),
      );
    if (danger.mate)
      return explain(
        move,
        "La misma jugada de su " +
          name +
          " ya no sería mate. Todavía tenés que defender a tu rey.",
      );
  }
}

// If the proposed move allows mate, prevention must start one turn earlier.
export function defenseFor(
  candidate: Move,
  advice: Advice,
  alternative: string,
  continuation?: string,
): Defense | undefined {
  const { reply } = advice;
  if (candidate.after !== reply.before) return;
  const response = legal(reply.after, continuation);
  if (response) {
    const defense = answer(response, advice);
    if (defense)
      return { ...defense, line: [candidate.lan, reply.lan, response.lan] };
  }
  if (
    !advice.danger &&
    !reply.captured &&
    !reply.san.includes("#") &&
    !reply.san.includes("+")
  )
    return;
  const move = legal(candidate.before, alternative);
  if (!move || move.lan === candidate.lan) return;
  const game = new Chess(move.after);
  if (losesImmediately(game)) return;
  const same = legal(move.after, reply.lan);
  if (reply.san.endsWith("#"))
    return explain(
      move,
      "Así evitás que te den jaque mate en la próxima jugada.",
      true,
    );
  if (!same)
    return explain(
      move,
      "Así el rival ya no puede hacer la jugada que viste en la amenaza.",
      true,
    );
  if (advice.danger && !advice.danger.mate) {
    const position = new Chess(same.after);
    const targets = advice.danger.arrows.map((a) => a.to);
    if (
      targets.every(
        (s) =>
          position.get(s)?.color !== move.color ||
          !position.attackers(s, reply.color).includes(same.to),
      )
    )
      return explain(
        move,
        "Si el rival responde igual, su " +
          names[reply.piece] +
          " ya no ataca las mismas piezas.",
        true,
      );
  }
  if (reply.captured && !same.captured)
    return explain(
      move,
      "Así evitás esa captura de tu " + names[reply.captured] + ".",
      true,
    );
  if (advice.danger?.mate) {
    const after = new Chess(same.after);
    if (!after.inCheck() && !after.isGameOver()) {
      after.move("--");
      if (!losesImmediately(after))
        return explain(
          move,
          "Aunque el rival responda igual, ya no amenaza mate en una jugada.",
          true,
        );
    }
  }
}
