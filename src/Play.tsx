import { SessionClock } from "./SessionClock";
import { defenseFor, type Defense } from "./defense";
import { steps } from "./visual";
import { VisualGuide } from "./VisualGuide";
import { describe, type Advice } from "./mentor";
import { useDemo } from "./useDemo";
import { distinct, moveGuides, opening } from "./guides";
import { route, type Arrow, type Phrase } from "./mentor";
import { ArrowKey } from "./Arrows";
import { useSaved } from "./storage";
import { Commentary, Reading, Narrator, type Spoken } from "./Commentary";
import { modeOf, modes, modeNames, selection, caution } from "./mentor";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  UserRound,
  Lightbulb,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  History,
  Undo2,
  ArrowDownUp,
  Plus,
  Square as Stop,
} from "lucide-react";
import { type Color, type Square } from "chess.js";
import { Board, Piece } from "./Board";
import { Engine, levels, type Analysis } from "./engine";
import {
  materialBalance,
  names,
  replay,
  result,
  risks,
  san,
  side,
} from "./chess";
import { sound, unlock, type Match } from "./storage";
import type { Dispatch, SetStateAction } from "react";

export function Play({
  match,
  save,
  newGame,
  voice,
  setVoice,
  audio,
  active,
}: {
  match: Match;
  save: Dispatch<SetStateAction<Match>>;
  newGame: () => void;
  voice: boolean;
  setVoice: (enabled: boolean) => void;
  audio: boolean;
  active: boolean;
}) {
  const { moves, color, level } = match;
  const mode = modeOf(match),
    learn = mode === "Aprender",
    solo = mode === "Jugar";
  const [visible, toggle] = useSaved("guides", true);
  const [repeat, setRepeat] = useState<number>();
  const sequence = useRef(0);
  const [speaking, setSpeaking] = useState<Spoken>();
  const [boardReset, resetSelection] = useState(0);
  const [chosen, choose] = useState<Square>();
  const [candidate, propose] = useState("");
  const [view, reveal] = useState<"idea" | "danger" | "defense">("idea");
  const [defense, suggestDefense] = useState<Defense>();
  const [warning, warn] = useState<Advice>();
  const [flip, rotate] = useState(false),
    [cursor, seek] = useState<number>(),
    [analysis, report] = useState<Analysis>(),
    [error, fail] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
  }, [moves, cursor, chosen, mode, voice]);
  // Wait for a gesture before playing audio on a restored game.
  const [started, startVoice] = useState(false);
  function enablePlayback() {
    unlock();
    startVoice(true);
  }
  const [voiceError, reportVoiceError] = useState(false);
  function changeVoice(value: boolean) {
    if (value) enablePlayback();
    setVoice(value);
    reportVoiceError(false);
  }
  useEffect(() => {
    if (!voice) {
      startVoice(false);
      setRepeat(undefined);
      reportVoiceError(false);
    }
  }, [voice]);
  const [quiet, silence] = useState(false);
  const count = moves.length,
    index = cursor ?? count,
    live = index === count;
  const game = useMemo(() => replay(moves), [moves]);
  const shown = live ? game : replay(moves.slice(0, index));
  const history = useMemo(() => game.history({ verbose: true }), [game]),
    last = history[index - 1];
  const orientation = flip ? (color === "w" ? "b" : "w") : color;
  const end = result(game),
    mine = game.turn() === color;
  // Only release the exact position the player just reviewed. Reloading or
  // undoing and replaying the same move must start a fresh pause.
  const [released, release] = useState<Match>();
  const waiting = learn && !mine && !end && count > 0 && released !== match;
  const paused = waiting && live && !error;
  const analyzed = analysis?.fen === game.fen() ? analysis : undefined;
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const engine = useRef<Engine | null>(null);
  const boardFrame = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => () => engine.current?.worker.terminate(), []);
  useEffect(() => {
    const box = scroll.current;
    if (box) box.scrollTop = Math.max(0, (Math.ceil(index / 2) - 2) * 36);
  }, [index]);
  useEffect(() => {
    if (end || waiting || !active || (mine && solo)) return;
    const controller = new AbortController(),
      signal = controller.signal;
    async function think() {
      const sf = (engine.current ??= new Engine());
      if (mine) {
        const a = analyzed ?? (await sf.search(game.fen(), signal));
        if (signal.aborted) return;
        report(a);
        if (candidate) {
          const m = replay([candidate], game.fen()).history({
            verbose: true,
          })[0];
          const next = await sf.search(m.after, signal);
          if (signal.aborted) return;
          const message = caution(m, a, next, mode);
          if (message) {
            if (mode === "Practicar") {
              const reply = message.reply;
              let continuation =
                next.line[0] === reply.lan ? next.line[1] : undefined;
              if (!continuation && message.danger) {
                const follow = await sf
                  .search(reply.after, signal)
                  .catch(() => undefined);
                if (signal.aborted) return;
                continuation = follow?.best;
              }
              suggestDefense(defenseFor(m, message, a.best, continuation));
            }
            warn(message);
          } else commit(candidate);
        }
        return;
      }
      const reply = await sf.search(game.fen(), signal, level);
      await new Promise((r) => setTimeout(r, 420));
      if (signal.aborted) return;
      const m = replay([reply.best], game.fen()).history({ verbose: true })[0];
      if (audioRef.current) sound(m);
      save((prev) =>
        prev === match ? { ...prev, moves: [...moves, m.lan] } : prev,
      );
    }
    think().catch(() => {
      if (!signal.aborted) {
        propose("");
        fail(true);
      }
    });
    return () => controller.abort();
  }, [match, end, active, candidate, waiting]);
  function reset() {
    setRepeat(undefined);
    demo.stop();
    silence(false);
    choose(undefined);
    propose("");
    warn(undefined);
    reveal("idea");
    suggestDefense(undefined);
  }
  function jump(i: number) {
    if (chosen) resetSelection((n) => n + 1);
    seek(i === count ? undefined : i);
    reset();
  }
  function reviewMove(i: number, withVoice = false) {
    jump(index - recent.length + 1 + i);
    if (withVoice) {
      unlock();
      setRepeat(++sequence.current);
    }
    const board = boardFrame.current;
    if (board && board.getBoundingClientRect().top < 0)
      board.scrollIntoView({ block: "center" });
  }
  function undo() {
    release(undefined);
    const remove = mine ? 2 : 1;
    save({ ...match, moves: moves.slice(0, -remove) });
    seek(undefined);
    reset();
  }
  function play(s: string) {
    if (learn && voice) enablePlayback();
    reset();
    if (solo || replay([...moves, s]).isGameOver()) commit(s);
    else propose(s);
  }
  function commit(s: string) {
    const m = replay([s], game.fen()).history({ verbose: true })[0];
    if (audioRef.current) sound(m);
    save({ ...match, moves: [...moves, s] });

    reset();
  }
  const danger = view === "danger" ? warning?.danger : undefined;
  const defending = view === "defense" ? defense : undefined;
  const preview =
    warning && candidate
      ? replay(
          defending?.line ??
            (danger ? [candidate, warning.reply.lan] : [candidate]),
          game.fen(),
        )
      : undefined;
  useEffect(() => {
    if (!warning || !active) return;
    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]"))
        reset();
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  });
  const ready = active && live && !end && mine && !error && !candidate;
  const demo = useDemo(
    moves,
    analyzed,
    engine,
    ready && learn,
    voice,
    reportVoiceError,
  );
  const scene = demo.scene;
  const discussion = demo.discussion;
  const board = scene?.game ?? preview ?? shown;
  const demoBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!demo.active && !preview && !(quiet && demo.canDiscuss)) return;
    const frame = boardFrame.current;
    const info = demoBox.current;
    if (!frame || !info) return;
    const top = frame.getBoundingClientRect().top;
    const bottom = Math.max(
      info.getBoundingClientRect().bottom,
      info.parentElement?.querySelector(".demo-line")?.getBoundingClientRect()
        .bottom ?? 0,
    );
    if (
      top < 0 ||
      bottom > innerHeight ||
      (innerWidth > 840 && frame.getBoundingClientRect().bottom > innerHeight)
    )
      window.scrollBy({ top: top - 12 });
  }, [
    demo.active,
    demo.debating,
    demo.canDiscuss,
    scene?.stage,
    preview?.fen(),
  ]);
  const showNotes = !!end || learn;
  const recent = history.slice(
    Math.max(0, index - (live && last?.color !== color ? 2 : 1)),
    index,
  );
  const dangers = learn ? risks(shown, color) : [],
    target = dangers.find((r) => r.attack);
  const threat = target
    ? "Ojo con tu " +
      names[target.type] +
      ". " +
      (target.attack
        ? "Tu oponente ataca esa pieza con su " +
          names[shown.get(target.attack)!.type] +
          ". "
        : "") +
      "Ninguna de tus otras piezas la protege."
    : "";
  const selected =
    chosen && learn && ready && shown.get(chosen)?.color === color
      ? selection(game, chosen)
      : undefined;
  const showGuides = visible || repeat !== undefined;
  const focus =
    repeat === undefined && speaking?.index !== undefined
      ? recent[speaking.index]
      : last;
  let arrows: Arrow[] = [];
  if (learn && !error) {
    if (showGuides) {
      if (candidate)
        arrows = [
          route(
            candidate.slice(0, 2) as Square,
            candidate.slice(2, 4) as Square,
            "own",
          ),
        ];
      else if (selected) arrows = distinct(selected.arrows);
      else if (focus) {
        arrows = moveGuides(focus, color, focus === last ? undefined : last);
        if (ready && focus === last && target?.attack && !game.inCheck())
          arrows = distinct([
            route(target.attack, target.square, "attack"),
            ...arrows,
          ]);
      } else if (ready && !count && voice && !quiet) arrows = opening();
    }
  }
  let title = "¿Cómo arrancás?",
    text =
      "Elegí tu primera jugada. Si dudás, te muestro una idea en el tablero.";
  let mark: Square | undefined;
  if (count) {
    title = "Tu próximo paso";
    text =
      count < 7
        ? "¿Hay algún caballo o alfil que todavía no salió? Fijate si puede ayudar en el centro."
        : "¿Qué cambió con la última jugada? Antes de mover, revisá los ataques y las defensas.";
    if (target) {
      title = "Pieza en peligro";
      text = threat;
      mark = target.square;
    }
    if (game.inCheck()) {
      title = "Estás en jaque";
      text =
        "Protegé al rey. ¿Podés moverlo, tapar el ataque o capturar al atacante?";
    }
  }
  if (!learn) {
    title = solo ? "Sin pistas" : "Practicá a tu ritmo";
    text = modes[mode];
    mark = undefined;
  }
  if (selected) {
    title = "Explorá tus opciones";
    text = selected.text;
    mark = undefined;
  }
  if (candidate) {
    title = "Revisando tu jugada…";
    text = "Estoy buscando posibles respuestas del rival.";
  }
  if (paused) {
    title = "Revisá tu jugada";
    text = "El rival espera hasta que toques Continuar.";
  } else if (!mine) {
    title = "Stockfish está pensando";
    text =
      learn && count > 0
        ? "Fijate cómo cambia la posición después de tu movimiento."
        : "Esperá la respuesta del rival.";
  }
  if (end) {
    title = "Fin de la partida";
    text = end + " Tocá una jugada del historial para entenderla.";
  }
  if (!live) {
    title = "Revisión de la partida";
    text = end
      ? "Usá las flechas del historial para recorrer la partida."
      : "Volvé al último movimiento para seguir jugando.";
  }
  if (error) {
    title = "Motor no disponible";
    text = "No pude cargar Stockfish. Revisá tu conexión y recargá la página.";
  }
  let intro: Phrase[] = [{ text, arrow: arrows[0] }];
  if (learn && ready) {
    if (selected?.phrases) intro = selected.phrases;
    else if (voice && !quiet && !count && !selected) {
      const [king, queen] = opening();
      intro = [
        {
          text: "¿Arrancamos? Probá avanzar dos pasos el peón que está delante de tu rey.",
          arrow: king,
        },
        {
          text: "¿Y si movés el de la dama? También les abrís camino a tus piezas.",
          arrow: queen,
        },
      ];
    }
  }
  if (quiet && ready && !demo.active && !demo.failed) {
    title = "Ahora te toca";
    intro = [
      {
        text: "La posición volvió a quedar como estaba. Jugá la que vos elijas.",
      },
    ];
  }
  if (speaking && learn) {
    const a = speaking.arrow;
    arrows =
      a && arrows.some((g) => g.from === a.from && g.to === a.to) ? [a] : [];
  }
  if (demo.active) arrows = scene?.arrow ? [scene.arrow] : [];
  if (warning)
    arrows = defending?.arrows ??
      danger?.arrows ?? [route(warning.reply.from, warning.reply.to, "attack")];
  const visual =
    learn &&
    !voice &&
    repeat === undefined &&
    !error &&
    !preview &&
    !candidate &&
    !end;
  const example = visual && !!scene && !demo.debating;
  const reviewing =
    visual &&
    !demo.active &&
    !quiet &&
    !chosen &&
    last &&
    (paused || ready || !live);
  const lesson = reviewing ? describe(last, color) : undefined;
  const notes: Phrase[] = lesson ? [...lesson.phrases] : selected ? intro : [];
  if (
    lesson &&
    ready &&
    target?.attack &&
    !game.inCheck() &&
    !notes.some(
      (p) => p.arrow?.from === target.attack && p.arrow?.to === target.square,
    )
  )
    notes.push({
      text: threat,
      arrow: route(target.attack, target.square, "attack"),
    });
  const pages = steps(notes);
  const current = Math.min(step, Math.max(0, pages.length - 1));
  const page = pages[current];
  const manual = visual && !demo.active && !!page;
  if (manual) {
    arrows = showGuides && page.arrow ? [page.arrow] : [];
    mark = undefined;
  }
  function giveTurn() {
    setRepeat(undefined);
    if (voice && started) unlock();
    release(match);
    const board = boardFrame.current;
    if (board && board.getBoundingClientRect().top < 0)
      board.scrollIntoView({ block: "center" });
  }

  // A history shortcut must never play a move or release the opponent.
  useEffect(() => {
    if (!active || demo.active || candidate || !count) return;
    function navigate(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        document.querySelector("dialog[open], .promotion")
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            "input, textarea, select, [role=slider], [role=textbox]",
          ))
      )
        return;
      const to = index + (event.key === "ArrowLeft" ? -1 : 1);
      if (to < 0 || to > count) return;
      event.preventDefault();
      jump(to);
    }
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  });

  const nextStep = example
    ? demo.next
    : () => setStep((current + 1) % pages.length);
  const tap = example || (manual && !ready && current < pages.length - 1);
  const score = game.isCheckmate()
    ? mine
      ? color === "w"
        ? -100
        : 100
      : color === "w"
        ? 100
        : -100
    : end
      ? 0
      : (analyzed?.score ?? 0);
  const balance = materialBalance(shown);
  function player(c: Color) {
    const advantage = c === "w" ? balance : -balance;
    const me = c === color;
    return (
      <div className="player">
        <span className={"avatar " + (me ? "me" : "")}>
          {me ? <UserRound /> : <Bot />}
        </span>
        <strong>{me ? "Vos" : "Stockfish"}</strong>
        {!me && <small>{levels[level]}</small>}
        <div className="taken">
          <span className="captures">
            {history
              .slice(0, index)
              .filter((m) => m.color === c && m.captured)
              .map((m, i) => (
                <Piece key={i} id={(c === "w" ? "b" : "w") + m.captured} />
              ))}
          </span>
          {advantage > 0 && (
            <strong
              className="material"
              title="Ventaja de material · Peón 1, caballo y alfil 3, torre 5, dama 9"
              aria-label={side(c) + " con ventaja de material de " + advantage}
            >
              +{advantage}
            </strong>
          )}
        </div>
        <SessionClock
          key={match.date + c}
          active={
            live &&
            !end &&
            !waiting &&
            !demo.active &&
            !candidate &&
            !error &&
            game.turn() === c
          }
        />
        <span className="color">
          <i className={c} />
          {side(c)}
        </span>
      </div>
    );
  }
  return (
    <>
      <div className="heading">
        <h1>{solo ? "Partida libre" : "Partida asistida"}</h1>
        <span className="status">
          <i />
          {demo.active
            ? "Ejemplo"
            : preview
              ? "Antes de mover"
              : end
                ? "Finalizada"
                : !live
                  ? "Revisión"
                  : mine
                    ? "Tu turno"
                    : paused
                      ? "En pausa"
                      : "Turno rival"}
        </span>
        <div className="modes" role="group" aria-label="Modo de juego">
          {modeNames.map((name) => (
            <button
              key={name}
              aria-pressed={mode === name}
              disabled={!!candidate}
              onClick={() => {
                if (mode === name) return;
                reset();

                save({ ...match, mode: name });
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="primary"
          onClick={() => {
            demo.stop();
            newGame();
          }}
        >
          <Plus />
          Nueva partida
        </button>
      </div>
      <div className="layout">
        <div className="table">
          {player(orientation === "w" ? "b" : "w")}
          <div
            className="frame"
            ref={boardFrame}
            data-demo={demo.active ? (scene?.stage ?? "thinking") : undefined}
          >
            {learn && live && !demo.active && !preview && (
              <div
                className="evaluation"
                title="Evaluación de la partida actual, desde las blancas"
              >
                <div
                  style={{
                    height: 50 + 45 * Math.tanh(score / 5) + "%",
                    [orientation === "w" ? "bottom" : "top"]: 0,
                  }}
                />
                <b style={{ [orientation === "w" ? "bottom" : "top"]: 6 }}>
                  {!analyzed && !end
                    ? "…"
                    : Math.abs(score) > 50
                      ? "M"
                      : score.toFixed(1)}
                </b>
              </div>
            )}
            <Board
              key={board.fen() + orientation + mode + boardReset}
              game={board}
              animateLast={!quiet || !!scene?.arrow || !!preview}
              orientation={orientation}
              play={
                scene?.stage === "choose"
                  ? discussion.play
                  : ready && !demo.active
                    ? play
                    : undefined
              }
              mark={demo.active ? scene?.mark : ready ? mark : undefined}
              advance={tap ? nextStep : undefined}
              spotlight={manual || example || preview ? arrows[0] : undefined}
              arrows={arrows}
              repeat={repeat}
              assist={learn}
              onSelect={(s) => {
                if (demo.active) return;
                setRepeat(undefined);
                choose(s);
                if (s) {
                  silence(false);
                  if (voice && learn) enablePlayback();
                }
              }}
            />
          </div>
          {player(orientation)}
          {learn && !demo.active && !preview && (
            <ArrowKey
              arrows={arrows}
              visible={showGuides}
              toggle={() => {
                setRepeat(undefined);
                toggle(!showGuides);
              }}
            />
          )}
        </div>
        <aside>
          <section className={paused ? "mentor paused" : "mentor"}>
            {(manual || example) && (
              <VisualGuide
                title={
                  example
                    ? scene.stage === "focus"
                      ? "Mirá esta pieza"
                      : scene.stage === "move"
                        ? "Mi jugada"
                        : "Una respuesta posible"
                    : selected
                      ? "Una opción"
                      : !live
                        ? "Revisión de la partida"
                        : last?.color === color
                          ? "Tu jugada"
                          : "Jugada del rival"
                }
                text={example ? scene.text : page.text}
                index={example ? demo.current : current}
                total={example ? demo.total : pages.length}
                giveTurn={paused ? giveTurn : undefined}
                next={nextStep}
                back={
                  example ? demo.back : () => setStep(Math.max(0, current - 1))
                }
                tap={tap}
                demo={example}
              />
            )}
            {((learn && ready) || preview) && (
              <div ref={demoBox} className="coach-action">
                {preview && warning ? (
                  <div className="inline-warning" role="alert">
                    <strong>
                      {view === "defense"
                        ? !defending
                          ? "Tu defensa"
                          : defending.instead
                            ? "Para evitarlo, cambiá tu jugada"
                            : "Después de su respuesta"
                        : danger
                          ? "Posible respuesta del rival"
                          : "Antes de mover"}
                    </strong>
                    <p>
                      {view === "defense" && !defense
                        ? "No encontré una defensa clara para esta jugada. Probá otra idea."
                        : (defending?.text ?? danger?.text ?? warning.text)}
                    </p>
                    {warning.danger && (
                      <button
                        className="show-danger"
                        onClick={() => reveal(danger ? "idea" : "danger")}
                      >
                        {danger ? "Volver a mi idea" : "Ver la amenaza"}
                      </button>
                    )}
                    {mode === "Practicar" && (defense || warning.danger) && (
                      <button
                        className="show-defense"
                        onClick={() =>
                          reveal(view === "defense" ? "idea" : "defense")
                        }
                      >
                        {view === "defense"
                          ? "Volver a mi idea"
                          : "Ver cómo defenderme"}
                      </button>
                    )}

                    <button className="primary" onClick={reset}>
                      {defending ? "Volver al tablero" : "Pensarlo de nuevo"}
                    </button>
                    {view !== "defense" && (
                      <button onClick={() => commit(candidate)}>
                        Jugar igual
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {demo.canDiscuss && (
                      <button
                        className="primary discuss"
                        onClick={() => {
                          unlock();
                          setRepeat(undefined);
                          choose(undefined);
                          resetSelection((n) => n + 1);
                          silence(true);
                          demo.discuss();
                        }}
                      >
                        ¿Y si el rival juega otra cosa?
                      </button>
                    )}
                    <button
                      className={
                        demo.canDiscuss
                          ? "show-me secondary"
                          : "primary show-me"
                      }
                      onClick={() => {
                        if (demo.active) {
                          demo.stop();
                          return;
                        }
                        setRepeat(undefined);
                        choose(undefined);
                        resetSelection((n) => n + 1);
                        silence(true);
                        if (voice) enablePlayback();
                        demo.start();
                      }}
                    >
                      {demo.active ? (
                        <>
                          <Stop />
                          Volver a la partida
                        </>
                      ) : (
                        <>
                          <Lightbulb />
                          ¿Qué harías vos?
                        </>
                      )}
                    </button>
                    {demo.failed && (
                      <p role="status">
                        No pude mostrar el ejemplo. Podés volver a intentarlo.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
            <div
              hidden={!!preview || manual || example}
              className={
                "intro" + (count || chosen || demo.active ? " compact" : "")
              }
            >
              <h2>
                <Sparkles />
                {demo.debating
                  ? scene?.stage === "choose"
                    ? "Jugá por el rival"
                    : scene?.stage === "check"
                      ? "Tu idea"
                      : scene?.stage === "follow"
                        ? "Cómo seguiría"
                        : "Otra opción"
                  : demo.active
                    ? scene?.stage === "reply"
                      ? "Una respuesta posible"
                      : scene?.stage === "move"
                        ? "Mi jugada"
                        : "Mirá el tablero"
                    : end
                      ? "Revisión"
                      : solo
                        ? "Jugar"
                        : "Tu mentor"}
                {showNotes && (voice || repeat !== undefined) && (
                  <Narrator
                    onVoiceError={reportVoiceError}
                    enabled={voice && started}
                    set={(v) => {
                      changeVoice(v);
                      if (!demo.active) silence(false);
                    }}
                    onSpeak={setSpeaking}
                    repeat={repeat}
                    startAtReply={
                      learn &&
                      live &&
                      mine &&
                      released?.moves.length === count - 1
                    }
                    moves={learn && selected ? [] : recent}
                    color={color}
                    intro={intro}
                    active={
                      active &&
                      !error &&
                      !demo.active &&
                      !quiet &&
                      !warning &&
                      !candidate &&
                      (mine || paused || !live || !!end)
                    }
                  />
                )}
              </h2>
              {voiceError && (
                <div className="voice-error" role="status">
                  No pude reproducir la voz. Revisá el volumen multimedia y
                  volvé a activar la voz.
                </div>
              )}
              {example || manual ? null : demo.active ? (
                <p className="demo-line" aria-live="polite">
                  <span
                    className={scene && !demo.debating ? "reading-now" : ""}
                  >
                    {scene?.text ?? "Estoy mirando la posición…"}
                  </span>
                </p>
              ) : (
                <>
                  <h3>{title}</h3>
                  <p aria-live="polite">
                    {learn ? (
                      <Reading
                        phrases={intro}
                        follow={!chosen}
                        current={
                          speaking?.index === undefined
                            ? speaking?.phrase
                            : undefined
                        }
                      />
                    ) : (
                      text
                    )}
                  </p>
                </>
              )}
            </div>
            {demo.debating && (
              <div className="discussion">
                {scene?.stage === "choose" ? (
                  <>
                    {discussion.capture && (
                      <button
                        className="primary"
                        onClick={() => discussion.play(discussion.capture!.lan)}
                      >
                        ¿Y si su {names[discussion.capture.piece]} captura mi{" "}
                        {names[discussion.capture.captured!]}?
                      </button>
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        unlock();
                        discussion.ask(
                          String(new FormData(e.currentTarget).get("query")),
                        );
                      }}
                    >
                      <input
                        name="query"
                        aria-label="Preguntar por una captura"
                        placeholder="¿Y si la reina come al alfil?"
                        maxLength={160}
                        required
                      />
                      <button type="submit">Preguntar</button>
                    </form>
                  </>
                ) : (
                  <>
                    {discussion.pending && (
                      <small role="status">
                        Estoy comparando las respuestas…
                      </small>
                    )}
                    {discussion.verdict?.alternative && (
                      <button
                        onClick={() =>
                          discussion.show(
                            discussion.view === "alternative"
                              ? undefined
                              : "alternative",
                          )
                        }
                      >
                        {discussion.view === "alternative"
                          ? "Volver a tu idea"
                          : "Ver otra sugerencia"}
                      </button>
                    )}
                    {discussion.verdict?.follow && (
                      <button
                        onClick={() =>
                          discussion.show(
                            discussion.view === "follow" ? undefined : "follow",
                          )
                        }
                      >
                        {discussion.view === "follow"
                          ? "Volver a tu idea"
                          : "Ver cómo sigo"}
                      </button>
                    )}
                    <button onClick={discussion.reset}>
                      Probar otra respuesta
                    </button>
                  </>
                )}
              </div>
            )}
            {!demo.active && !preview && showNotes && index > 0 && !visual && (
              <Commentary
                learn={learn}
                speaking={speaking}
                moves={recent}
                color={color}
                selected={
                  learn && showGuides && !chosen && !candidate
                    ? focus
                    : undefined
                }
                onReview={
                  learn && !candidate && visible ? reviewMove : undefined
                }
                onRepeat={
                  voice &&
                  learn &&
                  !candidate &&
                  !error &&
                  (mine || paused || !live || !!end)
                    ? (i) => reviewMove(i, true)
                    : undefined
                }
              />
            )}
            {manual && lesson && live && mine && recent.length === 2 && (
              <button className="review-previous" onClick={() => reviewMove(0)}>
                Ver mi jugada anterior
              </button>
            )}
            {paused && !manual && (
              <button className="primary continue-turn" onClick={giveTurn}>
                Continuar <ChevronRight />
              </button>
            )}
            {end && live && count > 1 && (
              <button className="primary replay" onClick={() => jump(1)}>
                Revisar desde la primera jugada
              </button>
            )}
            {!live && (
              <button className="primary replay" onClick={() => jump(count)}>
                {end ? "Volver al final" : "Volver a la partida"}
              </button>
            )}
          </section>
          <section className="history" inert={!!preview}>
            <h2>
              <History />
              Historial de jugadas
            </h2>
            <div className="columns">
              <span>#</span>
              <span>Blancas</span>
              <span>Negras</span>
            </div>
            <div className="rows" ref={scroll}>
              {!count ? (
                <div className="empty">Todavía no hay jugadas</div>
              ) : (
                history.map((m, i) =>
                  i % 2 ? null : (
                    <div className="row" key={i}>
                      <span>{1 + i / 2}.</span>
                      {[m, history[i + 1]].map(
                        (v, j) =>
                          v && (
                            <button
                              key={j}
                              className={index === i + j + 1 ? "active" : ""}
                              onClick={() => jump(i + j + 1)}
                            >
                              {san(v.san)}
                            </button>
                          ),
                      )}
                    </div>
                  ),
                )
              )}
            </div>
            <div className="controls">
              {[ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight].map(
                (Icon, i) => (
                  <button
                    key={i}
                    aria-label={
                      ["Inicio", "Anterior", "Siguiente", "Última"][i]
                    }
                    aria-keyshortcuts={
                      i === 1 ? "ArrowLeft" : i === 2 ? "ArrowRight" : undefined
                    }
                    title={
                      i === 1
                        ? "Jugada anterior (←)"
                        : i === 2
                          ? "Jugada siguiente (→)"
                          : undefined
                    }
                    disabled={i < 2 ? !index : live}
                    onClick={() => jump([0, index - 1, index + 1, count][i])}
                  >
                    <Icon />
                  </button>
                ),
              )}
            </div>
          </section>
          <div className="tools">
            <button
              disabled={
                !!candidate || !live || count <= (color === "b" ? 1 : 0)
              }
              onClick={undo}
            >
              <Undo2 />
              Deshacer
            </button>
            <button
              onClick={() => {
                choose(undefined);
                rotate(!flip);
              }}
            >
              <ArrowDownUp />
              Girar tablero
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}
