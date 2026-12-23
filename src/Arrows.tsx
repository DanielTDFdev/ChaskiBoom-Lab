import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import type { Square } from "chess.js";
import type { Arrow } from "./mentor";

export const arrowLabels = {
  own: "Tu movimiento",
  rival: "Rival",
  attack: "Ataque",
  cover: "Control o defensa",
  solution: "Mejor jugada",
};
export function Arrows({
  arrows,
  coord,
}: {
  arrows: Arrow[];
  coord: (s: Square) => number[];
}) {
  if (!arrows.length) return null;
  return (
    <svg
      className="arrow"
      viewBox="0 0 8 8"
      role="img"
      aria-label={arrows
        .map((a) => arrowLabels[a.kind] + " de " + a.from + " a " + a.to)
        .join(". ")}
    >
      {arrows.map(({ from, to, kind }) => {
        const [x, y] = coord(from),
          [tx, ty] = coord(to);
        const dx = tx - x,
          dy = ty - y;
        const length = Math.hypot(dx, dy);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const effect = kind === "attack" || kind === "cover";
        const start = effect ? 0.24 : 0.1;
        const end = length - 0.15;
        const tip = end - (effect ? 0.235 : 0.31);
        const half = effect ? 0.155 : 0.2;
        return (
          <g
            key={from + to}
            className={"guide guide-" + kind}
            data-from={from}
            data-to={to}
            data-kind={kind}
            transform={`translate(${x} ${y}) rotate(${angle})`}
          >
            <path
              d={`M${start} 0H${tip + 0.025}`}
              stroke="currentColor"
              strokeWidth={effect ? 0.095 : 0.145}
              strokeLinecap="round"
              strokeDasharray={effect && length > 1.3 ? ".16 .09" : undefined}
            />
            <path
              d={`M${tip} ${-half} L${end} 0 L${tip} ${half}Z`}
              fill="currentColor"
              stroke="currentColor"
              strokeWidth=".028"
              strokeLinejoin="round"
            />
          </g>
        );
      })}
    </svg>
  );
}

export function ArrowKey({
  arrows,
  visible,
  toggle,
}: {
  arrows: Arrow[];
  visible: boolean;
  toggle: () => void;
}) {
  const kinds = [...new Set(arrows.map((a) => a.kind))];
  return (
    <div className="arrow-key">
      <button
        aria-pressed={visible}
        onClick={toggle}
        title={visible ? "Ocultar flechas" : "Mostrar flechas"}
      >
        {visible ? <Eye /> : <EyeOff />}Flechas
      </button>
      {kinds.map((k) => (
        <span key={k}>
          <ArrowUpRight className={"guide-" + k} />
          {arrowLabels[k]}
        </span>
      ))}
    </div>
  );
}
