import { useEffect, useMemo, useState, type RefObject } from "react";
import type { Engine } from "./engine";
import type { Scene } from "./demo";
import {
  compare,
  directCapture,
  observation,
  interpretation,
  type Verdict,
} from "./discussion";
import { replay, reason, result } from "./chess";
import { route } from "./mentor";

export function useDiscussion(
  frames: Scene[],
  engine: RefObject<Engine | null>,
  enabled: boolean,
) {
  const [response, pick] = useState<string>();
  const [message, notify] = useState("");
  const [verdict, answer] = useState<Verdict>();
  const [view, show] = useState<"follow" | "alternative">();
  const proposal = enabled ? frames[1]?.game : undefined;
  const capture = useMemo(
    () => proposal && directCapture(proposal),
    [proposal],
  );
  const challenge = useMemo(
    () =>
      proposal && response
        ? replay([...proposal.history(), response])
        : undefined,
    [proposal, response],
  );
  const ended = challenge && !!result(challenge);
  function reset() {
    pick(undefined);
    answer(undefined);
    show(undefined);
    notify("");
  }
  useEffect(() => {
    if (!enabled) reset();
  }, [enabled]);
  function play(move: string) {
    reset();
    pick(move);
  }
  function ask(text: string) {
    if (!proposal) return;
    const { move, error } = interpretation(proposal, text);
    if (move) play(move);
    else notify(error ?? "");
  }
  useEffect(() => {
    if (!challenge || ended || !engine.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    compare(frames[0].game, frames[2].game, challenge, (fen) =>
      engine.current!.search(fen, signal, -1, 13),
    )
      .then((v) => {
        if (!signal.aborted) answer(v);
      })
      .catch(() => {
        if (!signal.aborted)
          answer({
            text: "No pude terminar la comparación. Podés intentar otra respuesta.",
          });
      });
    return () => controller.abort();
  }, [frames, challenge, ended, engine]);
  let scene: Scene | undefined;
  if (proposal) {
    scene = {
      stage: "choose",
      game: proposal,
      text:
        message ||
        "Ahora te toca jugar por tu oponente. ¿Qué harías vos? Mové una pieza o preguntame por una captura.",
    };
    if (challenge) {
      const reply = challenge.history({ verbose: true }).at(-1)!;
      scene = {
        stage: "check",
        game: challenge,
        text:
          observation(challenge) + (verdict?.text ? " " + verdict.text : ""),
        arrow: route(reply.from, reply.to, reply.captured ? "attack" : "rival"),
      };
      if (view && verdict?.[view]) {
        const board = replay(
          (view === "follow" ? challenge : frames[0].game).history(),
        );
        const m = board.move(verdict[view]!);
        scene = {
          stage: view,
          game: board,
          text:
            result(board) ||
            (view === "follow"
              ? "Desde ahí jugaría así. "
              : "¿Y si probamos algo distinto? Fijate en esta jugada. ") + reason(m),
          arrow: route(m.from, m.to, "solution"),
        };
      }
    }
  }
  return {
    scene,
    capture,
    play,
    ask,
    reset,
    verdict,
    view,
    show,
    pending: !!challenge && !ended && !verdict,
  };
}
