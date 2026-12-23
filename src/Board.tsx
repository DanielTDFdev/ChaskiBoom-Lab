import { createContext, useContext } from "react";
import { Arrows } from "./Arrows";
import type { Arrow } from "./mentor";
import { useRef, useState, type PointerEvent } from "react";
import { type Chess, type Color, type Square, SQUARES } from "chess.js";
import { names, side } from "./chess";
export const pieceSets = [
  "anarcandy",
  "caliente",
  "california",
  "cardinal",
  "cburnett",
  "celtic",
  "chessnut",
  "cooke",
  "dubrovny",
  "fantasy",
  "fresca",
  "gioco",
  "horsey",
  "icpieces",
  "kiwen-suwi",
  "maestro",
  "merida",
  "mpchess",
  "papercut",
  "pirouetti",
  "pixel",
  "spatial",
  "staunty",
  "totoy",
  "xkcd",
];
export const PieceSet = createContext("merida");

export function Piece({ id, effect = "" }: { id: string; effect?: string }) {
  const set = useContext(PieceSet);
  return (
    <img
      className={"piece " + effect}
      alt=""
      draggable={false}
      decoding="sync"
      src={"./pieces/" + set + "/" + id[0] + id[1].toUpperCase() + ".svg"}
    />
  );
}
type Props = {
  game: Chess;
  orientation: Color;
  play?: (s: string) => void;
  mark?: Square;
  arrows?: Arrow[];
  repeat?: number;
  advance?: () => void;
  spotlight?: Arrow;
  assist: boolean;
  animateLast?: boolean;
  onSelect?: (s?: Square) => void;
};
export function Board({
  game,
  orientation,
  play,
  mark,
  arrows = [],
  repeat,
  advance,
  spotlight,
  assist,
  animateLast = true,
  onSelect,
}: Props) {
  const [selected, setSelected] = useState<Square>();
  function select(s?: Square) {
    setSelected(s);
    onSelect?.(s);
  }
  const [promo, promote] = useState("");
  const [drag, setDrag] = useState<{ x: number; y: number }>();
  const start = useRef<{
    x: number;
    y: number;
    from: Square;
    old?: Square;
  } | null>(null);
  const squares = orientation === "w" ? SQUARES : [...SQUARES].reverse();
  const moves = selected ? game.moves({ square: selected, verbose: true }) : [];
  const last = game.history({ verbose: true }).at(-1);
  const mate = game.isCheckmate();
  function move(to: Square) {
    const m = moves.find((m) => m.to === to);
    if (m) {
      if (m.promotion) promote(m.from + to);
      else play?.(m.lan);
    }
    select(undefined);
  }
  function down(e: PointerEvent<HTMLButtonElement>, s: Square) {
    if (!play || !e.isPrimary || e.button !== 0) return;
    if (game.get(s)?.color !== game.turn()) {
      move(s);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, from: s, old: selected };
    select(s);
  }
  function up(e: PointerEvent) {
    const a = start.current;
    if (!a || !e.isPrimary) return;
    const dest = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("button")?.dataset.square as Square | undefined;
    // A shorter explanation can shift the board under a stationary pointer.
    const moved = Math.hypot(e.clientX - a.x, e.clientY - a.y) > 5;
    if (moved && dest && dest !== a.from) move(dest);
    else if (a.old === a.from && !drag) select(undefined);
    start.current = null;
    setDrag(undefined);
  }
  const coord = (s: Square) => [
    (squares.indexOf(s) % 8) + 0.5,
    Math.floor(squares.indexOf(s) / 8) + 0.5,
  ];
  return (
    <div
      className="board"
      onPointerMove={(e) => {
        const a = start.current;
        if (
          a &&
          e.isPrimary &&
          Math.hypot(e.clientX - a.x, e.clientY - a.y) > 5
        )
          setDrag({ x: e.clientX - a.x, y: e.clientY - a.y });
      }}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setDrag(undefined);
      }}
    >
      {squares.map((s, i) => {
        const p = game.get(s),
          dark = (i + Math.floor(i / 8)) % 2;
        const check =
          p?.type === "k" && p.color === game.turn() && game.inCheck();
        const active = selected === s;
        const animate = animateLast && last?.to === s && !drag;
        return (
          <button
            key={s}
            data-square={s}
            data-focus={spotlight?.to === s ? spotlight.kind : undefined}
            aria-label={
              s + (p ? " " + names[p.type] + " " + side(p.color) : "")
            }
            className={
              "cell " +
              (dark ? "dark " : "") +
              (check
                ? "check"
                : active || mark === s
                  ? "selected"
                  : last && (last.to === s || last.from === s)
                    ? "recent"
                    : "")
            }
            onPointerDown={(e) => down(e, s)}
            onClick={(e) => {
              if (advance && !play) return advance();
              if (e.detail === 0 && play)
                game.get(s)?.color === game.turn() ? select(s) : move(s);
            }}
          >
            {i % 8 === 0 && <small>{s[1]}</small>}
            {i > 55 && <small className="file">{s[0]}</small>}
            {p && (
              <span
                className={animate ? "arrive" : ""}
                style={
                  active && drag
                    ? {
                        transform:
                          "translate(" + drag.x + "px," + drag.y + "px)",
                        zIndex: 5,
                      }
                    : animate
                      ? {
                          translate:
                            (coord(last.from)[0] - coord(s)[0]) * 100 +
                            "% " +
                            (coord(last.from)[1] - coord(s)[1]) * 100 +
                            "%",
                        }
                      : {}
                }
              >
                <Piece
                  id={p.color + p.type}
                  effect={
                    mate && p.type === "k"
                      ? check
                        ? "fallen"
                        : "cheer"
                      : animate
                        ? last.captured
                          ? "land"
                          : "landSoft"
                        : ""
                  }
                />
              </span>
            )}
            {assist && moves.some((m) => m.to === s) && (
              <i className={p ? "ring" : ""} />
            )}
          </button>
        );
      })}
      {!drag && !promo && <Arrows key={repeat} arrows={arrows} coord={coord} />}
      {promo && (
        <div className="promotion">
          {["q", "r", "b", "n"].map((t) => (
            <button
              key={t}
              aria-label={names[t as keyof typeof names]}
              onClick={() => {
                promote("");
                play?.(promo + t);
              }}
            >
              <Piece id={game.turn() + t} />
            </button>
          ))}
          <button onClick={() => promote("")}>Cancelar</button>
        </div>
      )}
    </div>
  );
}
