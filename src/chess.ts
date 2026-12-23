import { Chess, type Color, type Move, type Square } from "chess.js";

export const names = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  q: "dama",
  k: "rey",
  r: "torre",
};
export const side = (c: Color) => (c === "w" ? "Blancas" : "Negras");
export function replay(moves: string[], fen?: string) {
  const g = new Chess(fen);
  for (const m of moves) g.move(m);
  return g;
}
export function san(s: string) {
  return s.replace(
    /[KQRBN]/g,
    (c) => ({ K: "R", Q: "D", R: "T", B: "A", N: "C" })[c]!,
  );
}
export function result(g: Chess) {
  if (g.isCheckmate())
    return (
      "Jaque mate. Ganan las " +
      side(g.turn() === "w" ? "b" : "w").toLowerCase() +
      "."
    );
  if (g.isStalemate()) return "Tablas por ahogado.";
  if (g.isThreefoldRepetition()) return "Tablas por repetición.";
  if (g.isInsufficientMaterial()) return "Tablas por material insuficiente.";
  return g.isDraw() ? "Tablas por la regla de las 50 jugadas." : "";
}
export function risks(g: Chess, color: Color) {
  const enemy = color === "w" ? "b" : "w";
  const captures =
    g.turn() === enemy
      ? g.moves({ verbose: true }).filter((m) => m.captured)
      : [];
  return g
    .board()
    .flat()
    .flatMap((p) => {
      if (
        !p ||
        p.color !== color ||
        p.type === "k" ||
        g.isAttacked(p.square, color)
      )
        return [];
      const capture = captures.find(
        (m) =>
          m.to === p.square ||
          (m.isEnPassant() && m.to[0] + m.from[1] === p.square),
      );
      return [
        {
          ...p,
          attack:
            capture?.from ??
            (g.attackers(p.square, enemy)[0] as Square | undefined),
          capture,
        },
      ];
    })
    .sort((a, b) => Number(!!b.attack) - Number(!!a.attack));
}
export function reason(m: Move) {
  const after = new Chess(m.after);
  if (after.isCheckmate())
    return "Así das mate. Tu oponente no puede salvar a su rey.";
  if (m.isKingsideCastle() || m.isQueensideCastle())
    return "Así alejás al rey del centro y sacás la torre del rincón.";
  if (m.promotion) return "Convertís tu peón en " + names[m.promotion] + ".";
  if (m.captured)
    return (
      "Te llevás su " +
      names[m.captured] +
      "." +
      (after.moves({ verbose: true }).some((r) => r.captured && r.to === m.to)
        ? " Tu oponente también podría capturar la pieza que movés."
        : "")
    );
  if (after.inCheck())
    return "Así ponés en jaque al rey de tu oponente y lo obligás a defenderse.";
  const before = new Chess(m.before);
  if (before.inCheck()) return "Así salís del jaque.";
  if (
    before.isAttacked(m.from, after.turn()) &&
    !after.isAttacked(m.to, after.turn())
  )
    return "Sacás la pieza del peligro.";
  const seen = after
    .board()
    .flat()
    .filter((p) => p && after.attackers(p.square, m.color).includes(m.to));
  const enemy = seen.find((p) => p?.color === after.turn());
  if (enemy) return "Desde ahí atacás su " + names[enemy.type] + ".";
  const friend = seen.find(
    (p) => p && p.type !== "k" && after.isAttacked(p.square, after.turn()),
  );
  if (friend)
    return "Así protegés tu " + names[friend.type] + ", que está bajo ataque.";
  if (["d4", "e4", "d5", "e5"].includes(m.to))
    return (
      "Ganás espacio en el centro." +
      (m.piece === "p" &&
      before
        .attackers(m.from, m.color)
        .some(
          (s) =>
            before.get(s)?.type === "b" &&
            after.attackers(m.from, m.color).includes(s),
        )
        ? " Además, le abrís paso al alfil."
        : "")
    );
  if (
    (["d4", "d5", "e4", "e5"] as Square[]).some((s) =>
      after.attackers(s, m.color).includes(m.to),
    )
  )
    return "Desde ahí ayudás a controlar el centro.";
  const protectedPiece = seen.find((p) => p?.type !== "k");
  if (protectedPiece)
    return "Así protegés tu " + names[protectedPiece.type] + ".";
  return "Fijate qué cambia cuando tu oponente responde.";
}
export const lessons = [
  {
    title: "Dejá de regalar piezas",
    fen: "4k3/8/8/3p4/4N3/8/5P2/4K3 w - - 0 1",
    prompt:
      "El peón de d5 ataca tu caballo. Movelo a una casilla donde lo defienda tu peón de f2.",
    answer: "e4g3",
    why: "En g3 el caballo queda protegido por f2 y fuera del ataque de d5.",
  },
  {
    title: "Controlá el centro",
    fen: new Chess().fen(),
    prompt:
      "Un peón central puede abrir líneas para el alfil de f1 y la dama. Avanzalo dos casillas.",
    answer: "e2e4",
    why: "Con e4 ocupás el centro, controlás d5 y liberás dos diagonales.",
  },
  {
    title: "Encontrá la horquilla",
    fen: "3k3r/8/8/4N3/8/8/8/4K3 w - - 0 1",
    prompt:
      "Buscá un salto de caballo que dé jaque y ataque la torre de h8 al mismo tiempo.",
    answer: "e5f7",
    why: "Desde f7 el caballo ataca d8 y h8. El rey tiene que salir del jaque.",
  },
  {
    title: "Mate en una",
    fen: "6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1",
    prompt:
      "Los peones le cierran el paso al rey negro. Aprovechá la última fila para dar mate.",
    answer: "e1e8",
    why: "La torre controla toda la fila y los peones bloquean las salidas.",
  },
];

// Count pieces still on the board so promotions and en passant are included.
export function materialBalance(game: Chess) {
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  return game
    .board()
    .flat()
    .reduce(
      (sum, p) => (p ? sum + (p.color === "w" ? 1 : -1) * values[p.type] : sum),
      0,
    );
}
