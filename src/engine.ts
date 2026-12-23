export type Analysis = {
  fen: string;
  best: string;
  score: number;
  line: string[];
};
export const levels = ["Principiante", "Intermedio", "Avanzado"];
export class Engine {
  worker = new Worker("./engine/stockfish.js");
  private queue = Promise.resolve();
  private failed = false;
  private reject?: () => void;
  constructor() {
    this.worker.onerror = () => {
      this.failed = true;
      this.reject?.();
    };
    this.worker.postMessage("uci");
  }
  search(fen: string, signal: AbortSignal, level = -1, depth = 10) {
    const job = this.queue.then(
      () =>
        new Promise<Analysis>((resolve, reject) => {
          if (this.failed || signal.aborted) return reject();
          const send = (s: string) => this.worker.postMessage(s);
          const timer = setTimeout(() => {
            this.failed = true;
            reject();
          }, 20000);
          this.reject = () => {
            clearTimeout(timer);
            reject();
          };
          let score = 0,
            line: string[] = [];
          const stop = () => send("stop");
          signal.addEventListener("abort", stop);
          this.worker.onmessage = ({ data: s }: { data: string }) => {
            const match = s.match(/score (cp|mate) (-?\d+).* pv (.+)/);
            if (match && !s.match(/multipv [2-9]/)) {
              score =
                (fen.includes(" w ") ? 1 : -1) *
                (match[1] === "mate"
                  ? Math.sign(+match[2]) * 100
                  : +match[2] / 100);
              line = match[3].split(" ");
            }
            if (s.startsWith("bestmove ")) {
              clearTimeout(timer);
              signal.removeEventListener("abort", stop);
              resolve({ fen, best: s.split(" ")[1], score, line });
            }
          };
          send("setoption name Skill Level value " + ([0, 6, 14][level] ?? 20));
          send("position fen " + fen);
          send("go depth " + ([3, 6, 10][level] ?? depth));
        }),
    );
    this.queue = job.then(
      () => {},
      () => {},
    );
    return job;
  }
}
