import { useState } from "react";
import { CheckCircle2, ArrowLeft, ChevronRight, BookOpen } from "lucide-react";
import { lessons, replay } from "./chess";
import { Board } from "./Board";
export function Academy({
  done,
  finish,
}: {
  done: number[];
  finish: (n: number) => void;
}) {
  const [index, set] = useState(-1),
    [feedback, say] = useState("");
  const lesson = lessons[index],
    success = feedback === "ok";
  function open(i: number) {
    set(i);
    say("");
  }
  if (!lesson)
    return (
      <>
        <h1>Academia</h1>
        <h2>Primeros pasos</h2>
        {lessons.map((l, i) => (
          <button className="course" key={i} onClick={() => open(i)}>
            {done.includes(i) ? <CheckCircle2 /> : <BookOpen />}
            {i + 1}. {l.title}
            <ChevronRight />
          </button>
        ))}
        <p>
          Próximamente · Aperturas, táctica avanzada, estrategia, finales y
          competición.
        </p>
      </>
    );
  const game = replay(success ? [lesson.answer] : [], lesson.fen);
  return (
    <>
      <button onClick={() => open(-1)}>
        <ArrowLeft />
        Academia
      </button>
      <h1>{lesson.title}</h1>
      <div className="layout">
        <Board
          key={game.fen()}
          game={game}
          orientation="w"
          assist
          play={
            success
              ? undefined
              : (s) => {
                  if (s === lesson.answer) {
                    finish(index);
                    say("ok");
                  } else
                    say(
                      "Es una jugada legal, pero no cumple la consigna. Probá otra vez.",
                    );
                }
          }
        />
        <section>
          <h2>{success ? "¡Muy bien!" : "Juegan las blancas"}</h2>
          <p>{success ? lesson.why : lesson.prompt}</p>
          {success ? (
            <button className="primary" onClick={() => open(index + 1)}>
              {index === lessons.length - 1
                ? "Volver a la academia"
                : "Siguiente lección"}
            </button>
          ) : (
            <p role="status">{feedback}</p>
          )}
        </section>
      </div>
    </>
  );
}
