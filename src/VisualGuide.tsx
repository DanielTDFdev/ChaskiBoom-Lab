import { ChevronLeft, ChevronRight, Hand } from "lucide-react";

export function VisualGuide({
  title,
  text,
  index,
  total,
  next,
  giveTurn,
  back,
  tap,
  demo,
}: {
  title: string;
  text: string;
  index: number;
  total: number;
  next: () => void;
  giveTurn?: () => void;
  back: () => void;
  tap: boolean;
  demo: boolean;
}) {
  const last = index === total - 1;
  const finish = last ? giveTurn : undefined;
  const lastLabel = giveTurn
    ? "Dar turno al rival"
    : demo
      ? "Terminar ejemplo"
      : "Ver de nuevo";
  return (
    <div className="visual-guide">
      <div className="step-heading">
        <strong>{title}</strong>
        <span>
          {index + 1} de {total}
        </span>
      </div>
      <div className="step-track" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i <= index ? "filled" : ""} />
        ))}
      </div>
      <p aria-live="polite" className={demo ? "demo-line" : ""}>
        {text}
      </p>
      {(total > 1 || demo || giveTurn) && (
        <div className="step-nav">
          <button disabled={!index} onClick={back} aria-label="Paso anterior">
            <ChevronLeft />
          </button>
          {tap && (
            <small>
              <Hand size={15} /> Tocá el tablero
            </small>
          )}
          <button
            className={
              giveTurn ? "step-next primary continue-turn" : "step-next"
            }
            onClick={finish ?? next}
          >
            {last ? lastLabel : "Continuar"}
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
