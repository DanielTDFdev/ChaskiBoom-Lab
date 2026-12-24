import { useEffect, useState } from "react";
import type { Color } from "chess.js";
export type Match = {
  moves: string[];
  color: Color;
  level: number;
  mode?: import("./mentor").Mode;
  date: number;
};
export const initial: Match = {
  moves: [],
  color: "w",
  level: 0,
  mode: "Aprender",
  date: Date.now(),
};
export function useSaved<T>(key: string, fallback: T) {
  const [value, set] = useState<T>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("chaskiboom-lab:1:" + key) ?? "null") ??
        fallback
      );
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("chaskiboom-lab:1:" + key, JSON.stringify(value));
    } catch {
      document.body.classList.add("storageFailed");
    }
  }, [key, value]);
  return [value, set] as const;
}
let ctx: AudioContext | undefined;
export function unlock() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume().catch(() => {});
    return ctx;
  } catch {}
}
export function sound(move: import("chess.js").Move) {
  const clip = /[+#]/.test(move.san)
    ? "check"
    : move.san.startsWith("O-O")
      ? "castle"
      : move.captured
        ? "come"
        : "move_" + move.color;
  void new Audio("./sounds/" + clip + ".mp3")
    .play()
    .catch(() => tone(!!move.captured));
}
function tone(capture: boolean) {
  if (!ctx) return;
  const o = ctx.createOscillator(),
    gain = ctx.createGain(),
    t = ctx.currentTime;
  o.frequency.value = capture ? 350 : 600;
  o.frequency.exponentialRampToValueAtTime(110, t + 0.07);
  gain.gain.value = 0.22;
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(gain).connect(ctx.destination);
  o.start();
  o.stop(t + 0.11);
}
