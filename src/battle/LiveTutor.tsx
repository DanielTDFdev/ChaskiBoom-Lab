import { createRoot } from "react-dom/client";
import { Chess, type Color, type Square } from "chess.js";
import { Arrows } from "../Arrows";
import { opening } from "../guides";
import {
  annotate,
  selection,
  type Phrase,
  type Arrow,
  type Mode,
} from "../mentor";
import { steps } from "../visual";
import { unlock } from "../storage";
import { narrate } from "../voice";

type AssistedMode = Exclude<Mode, "Jugar">;
const modeKey = "chaskiboom-lab:1:cpu-mode";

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

  private assisted: AssistedMode = "Aprender";
  private manual = false;
  private preview?: Arrow[];

  get mode(): Mode {
    return this.enabled.checked ? this.assisted : "Jugar";
  }

  get trainingMode(): AssistedMode {
    return this.assisted;
  }

  private remember(mode: AssistedMode) {
    this.assisted = mode;
    try {
      localStorage.setItem(modeKey, mode);
    } catch {}
  }

  setMode(mode: Mode) {
    if (mode === this.mode) return;
    if (mode !== "Jugar") this.remember(mode);
    this.enabled.checked = mode !== "Jugar";
    this.enabled.dispatchEvent(new Event("change"));
  }

  prepare(trainingMode?: AssistedMode) {
    if (trainingMode) this.remember(trainingMode);
    this.enabled.checked = !!trainingMode || this.preferred;
  }

  constructor(private orientation: () => Color) {
    try {
      if (localStorage.getItem(modeKey) === "Practicar")
        this.assisted = "Practicar";
    } catch {}
    this.enabled.addEventListener("change", () => {
      this.preferred = this.enabled.checked;
    });
    document.getElementById("liveBack")!.onclick = () => {
      if (this.index > 0) {
        this.index--;
        this.read();
      }
    };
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
    this.manual = false;
    this.preview = undefined;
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

  showPreview(arrows: Arrow[]) {
    this.preview = arrows;
    this.redraw();
  }

  stepOnBoard() {
    if (!this.manual) return false;
    if (this.index + 1 < this.pages.length) this.advance();
    return true;
  }

  redraw() {
    const arrow = this.pages[this.index]?.arrow;
    const arrows = this.preview ?? (arrow ? [arrow] : []);
    const white = this.orientation() === "w";
    this.layer.render(
      arrows.length ? (
        <Arrows
          arrows={arrows}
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
    document.getElementById("liveBack")!.hidden =
      !this.manual || this.index === 0;
    document.getElementById("liveNext")!.textContent = this.manual
      ? next
        ? "Continuar"
        : "Dar turno al rival"
      : next
        ? "Siguiente"
        : "Listo";
    document.getElementById("liveSkip")!.hidden = !next || this.manual;
    document.getElementById("liveText")!.scrollTop = 0;
    const schedule = (ms: number) => {
      if (this.manual || generation !== this.generation) return;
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

  private show(
    title: string,
    pages: Phrase[],
    done?: () => void,
    manual = false,
  ) {
    this.clear();
    this.index = 0;
    this.pages = pages;
    this.done = done;
    this.manual = manual;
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
      !!done && played.color === player,
    );
  }
}
