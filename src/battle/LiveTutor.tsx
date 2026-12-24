import { createRoot } from "react-dom/client";
import { Chess, type Color, type Square } from "chess.js";
import { Arrows } from "../Arrows";
import { opening } from "../guides";
import { annotate, selection, type Phrase } from "../mentor";
import { steps } from "../visual";
import { unlock } from "../storage";
import { narrate } from "../voice";

type Move = { from: Square; to: Square; promotion?: string };

function preference(name: string, fallback: boolean) {
  const key = "chaskiboom-lab:1:cpu-" + name;
  const input = document.getElementById(name) as HTMLInputElement;
  input.checked = fallback;
  try {
    const value = localStorage.getItem(key);
    if (value !== null) input.checked = value === "true";
  } catch {}
  input.addEventListener("change", () => {
    try {
      localStorage.setItem(key, String(input.checked));
    } catch {}
  });
  return input;
}

// The game owns the turn and clocks. The tutor only reads copies of positions.
export class LiveTutor {
  readonly enabled = preference("liveTutor", false);
  readonly voice = preference("liveVoice", true);
  private panel = document.getElementById("livePanel")!;
  private layer = createRoot(document.getElementById("liveArrows")!);
  private pages: Phrase[] = [];
  private index = 0;
  private cancel?: () => void;
  private timer?: number;
  private generation = 0;
  private done?: () => void;

  // Entrenar enciende la ayuda sólo para esta partida. Sólo un cambio
  // explícito del interruptor modifica la preferencia de la CPU.
  private preferred = this.enabled.checked;

  prepare(training: boolean) {
    this.enabled.checked = training || this.preferred;
  }

  constructor(private orientation: () => Color) {
    this.enabled.addEventListener("change", () => {
      this.preferred = this.enabled.checked;
    });
    document.getElementById("liveRepeat")!.onclick = () => {
      this.activateAudio();
      this.index = 0;
      this.read();
    };
    document.getElementById("liveNext")!.onclick = () => this.advance();
    document.getElementById("liveSkip")!.onclick = () => this.finish();
    this.voice.onchange = () => {
      this.activateAudio();
      if (this.pages.length) this.read();
    };
  }

  activateAudio() {
    if (this.enabled.checked && this.voice.checked) unlock();
  }

  private stop() {
    this.generation++;
    clearTimeout(this.timer);
    this.cancel?.();
    this.cancel = undefined;
  }

  clear() {
    this.stop();
    this.pages = [];
    this.done = undefined;
    this.layer.render(null);
    this.panel.hidden = true;
  }

  private finish() {
    const done = this.done;
    this.clear();
    done?.();
  }

  private advance() {
    if (this.index + 1 >= this.pages.length) return this.finish();
    this.index++;
    this.read();
  }

  redraw() {
    const arrow = this.pages[this.index]?.arrow;
    const white = this.orientation() === "w";
    this.layer.render(
      arrow ? (
        <Arrows
          arrows={[arrow]}
          coord={(square) => {
            const file = square.charCodeAt(0) - 97,
              rank = Number(square[1]) - 1;
            return white ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5];
          }}
        />
      ) : null,
    );
  }

  private read() {
    this.stop();
    const generation = this.generation;
    const current = this.pages[this.index];
    const next = this.pages[this.index + 1];
    this.redraw();
    document.getElementById("liveText")!.textContent = current.text;
    document.getElementById("liveCount")!.textContent =
      this.index + 1 + " / " + this.pages.length;
    document.getElementById("liveNext")!.textContent = next
      ? "Siguiente"
      : "Listo";
    document.getElementById("liveSkip")!.hidden = !next;
    const schedule = (ms: number) => {
      if (generation !== this.generation) return;
      this.timer = window.setTimeout(() => {
        if (generation === this.generation) this.advance();
      }, ms);
    };
    const silent = () => schedule(Math.max(2400, current.text.length * 48));
    if (this.voice.checked) {
      this.cancel = narrate(
        current.text,
        () => schedule(420),
        silent,
        next?.text,
      );
    } else silent();
  }

  private show(title: string, pages: Phrase[], done?: () => void) {
    this.clear();
    this.index = 0;
    this.pages = pages;
    this.done = done;
    document.getElementById("liveTitle")!.textContent = title;
    this.panel.hidden = false;
    this.read();
  }

  suggest(fen: string, from: Square) {
    const hint = selection(new Chess(fen), from);
    this.show("Una opción", hint.phrases ?? [{ text: hint.text }]);
  }

  intro() {
    const [king, queen] = opening();
    this.show("Apertura", [
      {
        text: "¿Arrancamos? Probá avanzar dos pasos el peón que está delante de tu rey.",
        arrow: king,
      },
      {
        text: "¿Y si movés el de la dama? También les abrís camino a tus piezas.",
        arrow: queen,
      },
    ]);
  }

  explain(before: string, move: Move, player: Color, done?: () => void) {
    const played = new Chess(before).move(move);
    this.show(
      played.color === player ? "Tu jugada" : "Jugada de la CPU",
      steps(annotate(played, player).phrases),
      done,
    );
  }
}
