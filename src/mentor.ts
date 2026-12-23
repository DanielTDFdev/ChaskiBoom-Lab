import {
  Chess,
  SQUARES,
  type Move,
  type Square,
  type Color,
  type PieceSymbol,
} from "chess.js";
import { names } from "./chess.ts";
import type { Analysis } from "./engine.ts";

export const modes = {
  Aprender:
    "Te explico cada jugada. Tu oponente espera a que toques Continuar.",
  Practicar: "Te aviso solo si una jugada puede costarte mucho.",
  Jugar: "Jugás sin ayuda. Cuando termine la partida, la revisamos juntos.",
};
export type Mode = keyof typeof modes;
export const modeNames = Object.keys(modes) as Mode[];
export const modeOf = (match: { mode?: Mode }) => match.mode ?? "Aprender";
const center: Square[] = ["d4", "e4", "d5", "e5"];
const worth = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const piece = (t: PieceSymbol) =>
  (t === "q" || t === "r" ? "la " : "el ") + names[t];
const controls = (g: Chess, from: Square, c: Color) =>
  SQUARES.filter((s) => g.attackers(s, c).includes(from));

// Describe observable effects, never an assumed plan or a verdict on move quality.
export type ArrowKind = "own" | "rival" | "attack" | "cover" | "solution";
export type Arrow = { from: Square; to: Square; kind: ArrowKind };
export const route = (from: Square, to: Square, kind: ArrowKind): Arrow => ({
  from,
  to,
  kind,
});
export type Phrase = { text: string; arrow?: Arrow };
export function annotate(m: Move, color: Color) {
  const before = new Chess(m.before),
    after = new Chess(m.after);
  const own = m.color === color,
    kind = own ? "own" : "rival";
  const movement = route(m.from, m.to, kind);
  const castle = m.isKingsideCastle() || m.isQueensideCastle();
  const phrases: Phrase[] = [
    {
      text: castle
        ? own
          ? "Enrocaste."
          : "Tu oponente enrocó."
        : (own ? "Moviste " : "Tu oponente movió ") + piece(m.piece) + ".",
      arrow: movement,
    },
  ];
  const add = (text: string, arrow = movement) => phrases.push({ text, arrow });
  function finish() {
    return {
      phrases,
      text: phrases
        .slice(1)
        .map((p) => p.text)
        .join(" "),
      arrows: [...new Set(phrases.map((p) => p.arrow!))],
    };
  }
  const enemy = after.turn();

  const cover = (to: Square) => route(m.to, to, "cover");
  const attack = (to: Square) => route(m.to, to, "attack");
  if (castle) {
    const file = m.isKingsideCastle();
    add(
      "El rey se va a un costado y la torre se mueve hacia el centro.",
      route(
        ((file ? "h" : "a") + m.to[1]) as Square,
        ((file ? "f" : "d") + m.to[1]) as Square,
        kind,
      ),
    );
  }
  if (m.captured) {
    const canTake = after
      .moves({ verbose: true })
      .some((r) => r.captured && r.to === m.to);
    add(
      (own ? "Capturaste " : "Tu oponente capturó ") +
        (m.isEnPassant() ? "al paso " : "") +
        (own
          ? piece(m.captured).replace(/^el /, "al ") + " de tu oponente"
          : "tu " + names[m.captured]) +
        "." +
        (canTake && !after.inCheck()
          ? own
            ? " Ojo, también te pueden comer la pieza que acabás de mover."
            : " Podés capturar la pieza que acaba de mover."
          : ""),
    );
  }
  if (m.promotion) add("El peón se convirtió en " + names[m.promotion] + ".");
  if (after.inCheck()) {
    const king = after
      .board()
      .flat()
      .find((p) => p?.type === "k" && p.color === enemy)!;
    for (const [i, from] of after.attackers(king.square, m.color).entries()) {
      add(
        i
          ? "Esta otra pieza también ataca al rey."
          : after.isCheckmate()
            ? own
              ? "¡Buena esa! Es jaque mate. Tu oponente ya no puede salvar a su rey."
              : "Es jaque mate. ¿Repasamos cómo llegó hasta tu rey?"
            : own
              ? "¡Jaque! Ahora le toca a tu oponente sacar a su rey del apuro."
              : "Ojo, tu rey está en jaque. ¿Cómo lo sacarías de ahí?",
        route(from, king.square, "attack"),
      );
    }
    return finish();
  }
  if (after.isStalemate()) {
    add(
      "La partida termina en empate. El rey no está en jaque, pero no queda ninguna jugada posible.",
    );
    return finish();
  }
  if (before.inCheck())
    add(
      own
        ? "Listo, tu rey ya salió del jaque."
        : "Así tu oponente sale del jaque.",
    );
  if (castle || phrases.length > 2) return finish();
  const seen = controls(after, m.to, m.color);
  const targets = seen
    .filter((s) => after.get(s)?.color === enemy)
    .sort((a, b) => worth[after.get(b)!.type] - worth[after.get(a)!.type]);
  const friend = seen.find(
    (s) =>
      after.get(s)?.color === m.color &&
      after.get(s)?.type !== "k" &&
      after.isAttacked(s, enemy),
  );
  if (friend)
    add(
      "Así le da una mano a " +
        piece(after.get(friend)!.type)
          .replace(/^el /, "este ")
          .replace(/^la /, "esta ") +
        ", que está bajo ataque.",
      cover(friend),
    );
  for (const [i, to] of targets.slice(0, 2).entries()) {
    const target = after.get(to)!.type;
    add(
      !i && !own && m.piece === "n"
        ? "Ojo con ese caballo. Desde ahí ataca tu " + names[target] + "."
        : !i && own && target === "q"
          ? "¿A quién estás atacando? ¡A la dama de tu oponente!"
          : (i ? "También ataca " : "Desde acá ataca ") +
            (own
              ? piece(target).replace(/^el /, "al ") + " de tu oponente"
              : "tu " + names[target]) +
            ".",
      attack(to),
    );
  }
  if (phrases.length > 1) return finish();
  const discovered = after
    .board()
    .flat()
    .find(
      (p) =>
        p?.color === enemy &&
        after
          .attackers(p.square, m.color)
          .some(
            (s) =>
              s !== m.to && !before.attackers(p.square, m.color).includes(s),
          ),
    );
  if (discovered) {
    const from = after
      .attackers(discovered.square, m.color)
      .find(
        (s) =>
          s !== m.to &&
          !before.attackers(discovered.square, m.color).includes(s),
      )!;
    add(
      "Al dejar libre el camino, " +
        piece(after.get(from)!.type) +
        " ahora ataca " +
        piece(discovered.type).replace(/^el /, "al ") +
        ".",
      route(from, discovered.square, "attack"),
    );
    return finish();
  }
  if (before.isAttacked(m.from, enemy) && !after.isAttacked(m.to, enemy))
    add("¿Viste el cambio? Antes la atacaban y acá ya no.");
  const central = seen.filter((s) => center.includes(s));
  if (center.includes(m.to) && !central.length)
    add("La pieza ocupa el centro y le deja menos espacio al otro lado.");
  for (const [i, to] of central.slice(0, 2).entries()) {
    add(
      i
        ? "Y esta otra también queda cubierta."
        : center.includes(m.to)
          ? "Ocupa el centro. ¿Ves esta casilla? También la cubre."
          : own
            ? "Desde acá cubre una casilla del centro. Si tu oponente entra ahí, queda bajo ataque."
            : "Ahora cubre esta parte del centro. Ojo si llevás una pieza ahí.",
      cover(to),
    );
  }
  if (m.piece === "p") {
    const opens = before
      .attackers(m.from, m.color)
      .filter(
        (s) =>
          ["b", "q", "r"].includes(before.get(s)!.type) &&
          after.attackers(m.from, m.color).includes(s),
      );
    for (const [i, from] of opens.slice(0, 2).entries())
      add(
        (i ? "También le abre paso " : "Fijate cómo le abre paso ") +
          ("a " + piece(before.get(from)!.type)).replace(/^a el /, "al ") +
          ".",
        route(from, m.from, "cover"),
      );
  }
  if (phrases.length === 1) {
    const defended = seen.find(
      (s) => after.get(s)?.color === m.color && after.get(s)?.type !== "k",
    );
    const gained = seen.find(
      (s) => !before.attackers(s, m.color).includes(m.from),
    );
    if (defended)
      add(
        "Desde acá protege " +
          piece(after.get(defended)!.type).replace(/^el /, "al ") +
          ".",
        cover(defended),
      );
    else if (gained)
      add(
        "Ahora cubre esta casilla. Antes no llegaba hasta ahí.",
        cover(gained),
      );
    else
      add(
        "Deja libre el lugar que ocupaba. Fijate si otra pieza puede aprovecharlo.",
      );
  }
  return finish();
}
export function explain(m: Move) {
  return annotate(m, m.color).text;
}
export function selection(g: Chess, from: Square) {
  const moves = g.moves({ square: from, verbose: true });
  const label = names[g.get(from)!.type];
  if (!moves.length)
    return {
      text: "Por ahora no podés mover tu " + label + ". Probá con otra pieza.",
      arrows: [] as Arrow[],
    };
  const preferred =
    moves.find((m) => m.captured) ??
    moves.find((m) => center.includes(m.to)) ??
    moves[0];
  const info = annotate(preferred, g.turn());
  const intro = "Una opción es mover tu " + label + " acá.";
  return {
    arrows: info.arrows,
    text: intro + " " + info.text,
    phrases: [{ text: intro, arrow: info.arrows[0] }, ...info.phrases.slice(1)],
  };
}
export function describe(m: Move, color: Color) {
  return {
    label: (m.color === color ? "Vos" : "Rival") + " · " + names[m.piece],
    ...annotate(m, color),
  };
}
export type Advice = {
  text: string;
  reply: Move;
  danger?: { text: string; arrows: Arrow[]; mate?: boolean };
};

// Look for an immediate threat, not a forced win. Passing is only a probe.
// Confirm that the same mate actually occurs after a legal intervening move.
function mateThreat(position: Chess) {
  if (position.isGameOver() || position.inCheck()) return;
  const probe = new Chess(position.fen());
  probe.move("--");
  const threats = probe
    .moves({ verbose: true })
    .filter((m) => m.san.endsWith("#"));
  if (!threats.length) return;
  for (const defense of position.moves({ verbose: true })) {
    const after = new Chess(defense.after);
    if (after.isGameOver()) continue;
    const replies = after.moves({ verbose: true });
    const mate = threats.find((t) =>
      replies.some((r) => r.lan === t.lan && r.san.endsWith("#")),
    );
    if (mate) return mate;
  }
}

function practiceAdvice(m: Move, reply: Move): Advice {
  const after = new Chess(reply.after);
  const enemy = names[reply.piece];
  const start =
    m.piece === "p" && !m.captured
      ? "Si avanzás el peón, "
      : "Si movés tu " + names[m.piece] + ", ";
  if (after.isDraw())
    return {
      reply,
      text: "Con esta respuesta, tu oponente podría empatar la partida.",
    };
  if (after.inCheck()) {
    const check = reply.captured
      ? "capturar tu " + names[reply.captured] + " y darte jaque"
      : "darte jaque";
    return {
      reply,
      text:
        start +
        "tu oponente puede " +
        check +
        ". Tendrías que proteger a tu rey antes de seguir con tu plan.",
    };
  }
  const proposed = new Chess(m.after);
  const before = new Chess(m.before);
  const opened = proposed
    .attackers(reply.from, m.color)
    .find(
      (from) =>
        from !== m.to && !before.attackers(reply.from, m.color).includes(from),
    );
  const intro = opened
    ? start +
      "le abrís paso a tu " +
      names[proposed.get(opened)!.type] +
      " para atacar " +
      ("a " + piece(reply.piece)).replace(/^a el /, "al ") +
      " rival. "
    : "";
  const mate = mateThreat(after);
  if (mate) {
    const arrows = [route(mate.from, mate.to, "attack")];
    const attacker = names[mate.piece];
    let detail =
      "La flecha roja muestra dónde " +
      piece(mate.piece) +
      " rival podría darte mate.";
    const end = new Chess(mate.after);
    const support = end
      .attackers(mate.to, reply.color)
      .find((s) => after.get(s)?.color === reply.color);
    if (support) {
      arrows.push(route(support, mate.to, "cover"));
      const king = end
        .board()
        .flat()
        .find((p) => p?.type === "k" && p.color === m.color)!;
      const adjacent = end.attackers(mate.to, m.color).includes(king.square);
      detail += adjacent
        ? " Tu rey no podría capturar " +
          piece(mate.promotion ?? mate.piece).replace(/^el /, "al ") +
          " porque " +
          piece(end.get(support)!.type) +
          " rival protege esa casilla."
        : " La flecha azul muestra cómo " +
          piece(end.get(support)!.type) +
          " rival protege esa casilla.";
    }
    const escape =
      intro && !reply.captured && !after.isAttacked(reply.to, m.color);
    const approach = escape
      ? intro +
        "Pero " +
        piece(reply.piece) +
        " puede escapar hacia la casilla marcada."
      : start +
        "tu oponente puede responder con " +
        piece(reply.piece) +
        " como muestra la flecha.";
    return {
      reply,
      text:
        approach +
        " Si no frenás el ataque, su " +
        attacker +
        " podría darte jaque mate en la jugada siguiente.",
      danger: { text: detail, arrows, mate: true },
    };
  }
  if (reply.captured) {
    const recapture = after
      .moves({ verbose: true })
      .some((r) => r.to === reply.to && r.captured);
    return {
      reply,
      text:
        start +
        "su " +
        enemy +
        " puede capturar tu " +
        names[reply.captured] +
        ". " +
        (recapture
          ? "Podrías capturar esa pieza a cambio. ¿Te conviene?"
          : "¿Podés proteger tu " +
            names[reply.captured] +
            " antes de seguir?"),
    };
  }
  if (reply.promotion)
    return {
      reply,
      text:
        start +
        "tu oponente puede convertir su peón en " +
        names[reply.promotion] +
        ".",
    };
  const targets = after
    .board()
    .flat()
    .filter(
      (p): p is NonNullable<typeof p> =>
        !!p &&
        p.color === m.color &&
        after.attackers(p.square, reply.color).includes(reply.to),
    )
    .sort((a, b) => worth[b.type] - worth[a.type]);
  const target = targets[0];
  if (target) {
    const second = targets.find((t) => t.type !== target.type);
    const hit =
      "tu " +
      names[target.type] +
      (second ? " y tu " + names[second.type] : "");
    const arrows = [route(reply.to, target.square, "attack")];
    if (second) arrows.push(route(reply.to, second.square, "attack"));
    const why = second
      ? "¿Cómo protegerías las dos piezas a la vez?"
      : "¿Cómo protegerías tu " + names[target.type] + "?";
    return {
      reply,
      text:
        (intro ? intro + "Pero su " : start + "su ") +
        enemy +
        " puede moverse y atacar " +
        hit +
        ". " +
        why,
      danger: {
        text: "Desde ahí, " + piece(reply.piece) + " rival ataca " + hit + ".",
        arrows,
      },
    };
  }
  return {
    reply,
    text:
      "Tu oponente podría mover su " +
      enemy +
      " como muestra la flecha. Antes de seguir, fijate si dejás alguna pieza sin protección.",
  };
}
export function caution(
  m: Move,
  base: Analysis,
  next: Analysis,
  mode: Mode,
): Advice | "" {
  const loss = (base.score - next.score) * (m.color === "w" ? 1 : -1);
  if (
    m.lan === base.best ||
    mode === "Jugar" ||
    base.fen !== m.before ||
    next.fen !== m.after ||
    loss < (mode === "Practicar" ? 2 : 1)
  )
    return "";
  const g = new Chess(m.after);
  const reply = g.moves({ verbose: true }).find((r) => r.lan === next.best);
  if (!reply) return "";
  if (reply.san.includes("#"))
    return {
      reply,
      text: "Tu oponente podría darte jaque mate en la próxima jugada. ¿Cómo podrías proteger a tu rey?",
    };
  if (mode === "Practicar") return practiceAdvice(m, reply);
  return {
    reply,
    text: reply.captured
      ? "Ojo, tu oponente podría capturar tu " +
        names[reply.captured] +
        " con su " +
        names[reply.piece] +
        ". ¿Hay otra forma de jugar?"
      : "Tu oponente podría mover su " +
        names[reply.piece] +
        ". " +
        annotate(reply, m.color).text,
  };
}
