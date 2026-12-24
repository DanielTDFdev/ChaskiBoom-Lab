import { Chess, type Square } from "chess.js";
import { replay } from "../chess";
import { defenseFor } from "../defense";
import { Engine } from "../engine";
import { caution, route, type Mode, type Arrow } from "../mentor";

type Preview = { label: string; text: string; fen: string; arrows: Arrow[] };
let engine: Engine | undefined;

// La propuesta y las variantes sólo se juegan sobre copias de la posición.
export async function reviewMove(
  fen: string,
  from: Square,
  to: Square,
  mode: Mode,
  signal: AbortSignal,
): Promise<Preview[]> {
  const game = new Chess(fen);
  const move = game.move({ from, to, promotion: "q" });
  if (game.isGameOver()) return [];
  const sf = (engine ??= new Engine());
  const search = async (position: string) => {
    try {
      const result = await sf.search(position, signal);
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (!signal.aborted && sf === engine) {
        sf.worker.terminate();
        engine = undefined;
      }
      throw error;
    }
  };
  const base = await search(move.before);
  if (base.best === move.lan) return [];
  const next = await search(move.after);
  const advice = caution(move, base, next, mode);
  if (!advice) return [];
  const { reply, danger } = advice;
  const previews: Preview[] = [
    {
      label: "Mi idea",
      text: advice.text,
      fen: move.after,
      arrows: [route(reply.from, reply.to, "attack")],
    },
  ];
  if (mode === "Practicar") {
    previews.push({
      label: "Amenaza",
      text: danger?.text ?? advice.text,
      fen: reply.after,
      arrows: danger?.arrows ?? previews[0].arrows,
    });
    let continuation = next.line[0] === reply.lan ? next.line[1] : undefined;
    if (!continuation && danger)
      continuation = (await search(reply.after)).best;
    const defense = defenseFor(move, advice, base.best, continuation);
    if (defense)
      previews.push({
        label: "Defensa",
        text: defense.text,
        fen: replay(defense.line, move.before).fen(),
        arrows: defense.arrows,
      });
    else previews[1].text += " No encontré una defensa clara.";
  }
  return previews;
}
