import { PieceSet, pieceSets } from "./Board";
import { VoiceSettings } from "./VoiceSettings";
import { modeOf, modeNames, modes, type Mode } from "./mentor";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  ChessKnight,
  GraduationCap,
  ChartNoAxesColumn,
  Music2,
  VolumeX,
  Settings,
  X,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/cinzel";
import "@fontsource-variable/eb-garamond";
import "./style.css";
import { Play } from "./Play";
import { Academy } from "./Academy";
import { levels } from "./engine";
import { lessons, replay, result, side, san } from "./chess";
import { initial, useSaved, unlock, type Match } from "./storage";
import { version } from "../package.json";

function App() {
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    const service = navigator.serviceWorker;
    if (!service) return;
    // The first installation claims this page too. Only announce replacements.
    let current = service.controller;
    function changed() {
      if (current && service.controller && service.controller !== current)
        setUpdateReady(true);
      current = service.controller;
    }
    service.addEventListener("controllerchange", changed);
    return () => service.removeEventListener("controllerchange", changed);
  }, []);
  const [match, save] = useSaved("game", initial),
    [archive, store] = useSaved<Match[]>("archive", []),
    [done, finish] = useSaved<number[]>("done", []);
  // Older versions persisted true automatically on the first move.
  const [voice, setVoice] = useSaved("narration", false);
  const [set, selectSet] = useSaved("pieces", "merida");
  const [light, theme] = useSaved("light", false),
    [audio, sound] = useSaved("audio", true);
  const [tab, go] = useState(location.hash === "#cursos" ? 1 : 0),
    [modal, open] = useState(""),
    [draft, edit] = useState(match);
  const titles = ["Partida", "Academia", "Progreso"];
  const all = [match, ...archive].filter((m) => m.moves.length);
  return (
    <PieceSet.Provider value={pieceSets.includes(set) ? set : "merida"}>
      <div
        className={light ? "app light" : "app"}
        onPointerDown={audio ? unlock : undefined}
      >
        <header>
          <div className="bar">
            <a className="home-link" href="./" aria-label="Volver al inicio">
              <strong>
                <img src="./battle/logo.webp" alt="" />
                <span className="wordmark">
                  ChaskiBoom-Lab
                  <small>
                    BattleChess 2D <span className="version">v{version}</span>
                  </small>
                </span>
              </strong>
            </a>
            <nav>
              {[ChessKnight, GraduationCap, ChartNoAxesColumn].map(
                (Icon, i) => (
                  <button
                    key={i}
                    className={tab === i ? "current" : ""}
                    onClick={() => go(i)}
                  >
                    <Icon />
                    {titles[i]}
                  </button>
                ),
              )}
            </nav>
            <div className="icons">
              <button
                aria-label={
                  audio
                    ? "Silenciar las piezas"
                    : "Activar sonido de las piezas"
                }
                onClick={() => {
                  unlock();
                  sound(!audio);
                }}
              >
                {audio ? <Music2 /> : <VolumeX />}
              </button>
              <button
                aria-label="Configuración"
                onClick={() => open("Configuración")}
              >
                <Settings />
              </button>
            </div>
          </div>
        </header>
        {updateReady && (
          <div role="status" className="update-ready">
            Hay una versión nueva.
            <button onClick={() => window.location.reload()}>Actualizar</button>
          </div>
        )}
        <main>
          <div className="storage">
            No se pudo guardar el progreso en este dispositivo.
          </div>
          <div hidden={tab !== 0}>
            <Play
              key={match.date}
              match={match}
              save={save}
              active={!tab}
              voice={voice}
              setVoice={setVoice}
              audio={audio}
              newGame={() => {
                edit(match);
                open("Nueva partida");
              }}
            />
          </div>
          {tab === 1 && (
            <Academy
              done={done}
              finish={(i) => finish([...new Set([...done, i])])}
            />
          )}
          {tab === 2 && (
            <>
              <h1>Tu progreso</h1>
              <section>
                <h2>
                  Lecciones completadas · {done.length} de {lessons.length}
                </h2>
                <progress max={lessons.length} value={done.length} />
                {done.map((i) => (
                  <p key={i}>{lessons[i].title}</p>
                ))}
                <button className="primary" onClick={() => go(1)}>
                  Ir a la academia
                </button>
              </section>
              <h2>Historial de partidas · {all.length}</h2>
              {!all.length && (
                <p>Tu primera partida aparecerá acá cuando empieces a jugar.</p>
              )}
              {all.map((m) => (
                <details key={m.date}>
                  <summary>
                    {new Date(m.date).toLocaleDateString("es-AR")} ·{" "}
                    {side(m.color)} · {levels[m.level]} ·{" "}
                    {result(replay(m.moves)) ||
                      (m === match ? "En curso" : "Interrumpida")}
                  </summary>
                  <p>{replay(m.moves).history().map(san).join(" ")}</p>
                </details>
              ))}
              <p>
                Próximamente · Evaluación de nivel y recomendaciones por
                habilidad.
              </p>
            </>
          )}
        </main>
        {modal && (
          <dialog
            ref={(d) => {
              if (d && !d.open) d.showModal();
            }}
            onCancel={() => open("")}
          >
            <h2>
              {modal}
              <button aria-label="Cerrar" onClick={() => open("")}>
                <X />
              </button>
            </h2>
            {modal === "Configuración" ? (
              <>
                <label>
                  Piezas 2D
                  <select
                    value={set}
                    onChange={(e) => selectSet(e.target.value)}
                  >
                    {pieceSets.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tema claro
                  <input
                    type="checkbox"
                    checked={light}
                    onChange={() => theme(!light)}
                  />
                </label>
                <label>
                  Sonido de las piezas
                  <input
                    type="checkbox"
                    checked={audio}
                    onChange={() => sound(!audio)}
                  />
                </label>
                <label>
                  Voz del tutor
                  <input
                    type="checkbox"
                    checked={voice}
                    onChange={() => {
                      if (!voice) unlock();
                      setVoice(!voice);
                    }}
                  />
                </label>
                {voice && <VoiceSettings />}
                <p>ChaskiBoom-Lab BattleChess 2D · v{version}</p>
                <p>
                  <a href="./credits.html" target="_blank" rel="noreferrer">
                    Licencias y código de Stockfish
                  </a>
                </p>
              </>
            ) : (
              <>
                <label>
                  Jugás con
                  <select
                    value={draft.color}
                    onChange={(e) =>
                      edit({
                        ...draft,
                        color: e.target.value === "b" ? "b" : "w",
                      })
                    }
                  >
                    <option value="w">Blancas</option>
                    <option value="b">Negras</option>
                  </select>
                </label>
                <label>
                  Dificultad
                  <select
                    value={draft.level}
                    onChange={(e) => edit({ ...draft, level: +e.target.value })}
                  >
                    {levels.map((v, i) => (
                      <option key={v} value={i}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Modo de juego
                  <select
                    value={modeOf(draft)}
                    onChange={(e) =>
                      edit({ ...draft, mode: e.target.value as Mode })
                    }
                  >
                    {modeNames.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                <p>{modes[modeOf(draft)]}</p>
                {!!match.moves.length && (
                  <p>La partida actual se guardará en tu historial.</p>
                )}
                <button
                  className="primary"
                  onClick={() => {
                    if (match.moves.length) store([match, ...archive]);
                    save({ ...draft, moves: [], date: Date.now() });
                    open("");
                  }}
                >
                  Empezar partida
                </button>
              </>
            )}
          </dialog>
        )}
      </div>
    </PieceSet.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
