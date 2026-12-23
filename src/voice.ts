import { hasDaniela, recording } from "./recordings";
import { prepareNext, selected, synthesize } from "./alex";
import { unlock } from "./storage";

let worker: Worker | undefined;
let serial = 0;
let useLocal = false;

// Each phrase owns its audio and timers. A late event must never advance a
// cancelled demonstration or read the next move over a new one.
export function narrate(
  text: string,
  done: () => void,
  failed: () => void,
  next?: string,
) {
  let stopped = false;
  let local = false;
  let speech: SpeechSynthesisUtterance | undefined;
  let source: AudioBufferSourceNode | undefined;
  let timer: number;
  const id = ++serial;
  function finish(ok: boolean) {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (source) source.onended = null;
    if (ok) done();
    else failed();
  }
  function limit(ms: number, action: () => void) {
    clearTimeout(timer);
    timer = window.setTimeout(action, ms);
  }
  async function fallback() {
    if (stopped || local) return;
    local = true;
    if (speech) window.speechSynthesis.cancel();
    limit(5000, () => finish(false));
    try {
      const context = unlock();
      if (!context) return finish(false);
      const synth = (worker ??= new Worker("./engine/voice.js"));
      synth.onerror = () => {
        synth.terminate();
        worker = undefined;
        finish(false);
      };
      synth.onmessage = async ({ data }) => {
        if (stopped || data.id !== id) return;
        try {
          const audio = await context.decodeAudioData(data.wav);
          if (stopped) return;
          if (context.state !== "running") return finish(false);
          source = context.createBufferSource();
          source.buffer = audio;
          source.connect(context.destination);
          source.onended = () => finish(true);
          source.start();
          useLocal = true;
          limit(audio.duration * 1000 + 2000, () => finish(false));
        } catch {
          finish(false);
        }
      };
      synth.postMessage({ text, id });
    } catch {
      finish(false);
    }
  }
  let cancelAlex: (() => void) | undefined;
  function standard() {
    if (stopped) return;
    try {
      const synth = window.speechSynthesis;
      if (
        !useLocal &&
        synth &&
        typeof SpeechSynthesisUtterance !== "undefined"
      ) {
        const voices = synth.getVoices?.() ?? [];
        const spanish = voices.filter((v) => /^es([-_]|$)/i.test(v.lang));
        const choice =
          spanish.find((v) => /^es[-_]AR$/i.test(v.lang)) ??
          spanish.find((v) => v.localService) ??
          spanish[0];
        if (voices.length && !choice) void fallback();
        else {
          speech = new SpeechSynthesisUtterance(text);
          if (choice) speech.voice = choice;
          speech.lang = choice?.lang ?? "es-AR";
          speech.rate = 0.96;
          speech.volume = 1;
          speech.onend = () => {
            if (!local) finish(true);
          };
          speech.onerror = () => void fallback();
          speech.onstart = () => {
            if (!stopped && !local)
              limit(Math.max(9000, text.length * 170), () => void fallback());
          };
          if (synth.paused) synth.resume();
          limit(2200, () => void fallback());
          synth.speak(speech);
        }
      } else void fallback();
    } catch {
      void fallback();
    }
  }
  function previous() {
    if (stopped) return;
    if (selected()) {
      const context = unlock();
      if (context)
        cancelAlex = synthesize(
          text,
          (samples) => {
            if (stopped) return;
            try {
              if (context.state !== "running") return fallback();
              const audio = context.createBuffer(1, samples.length, 24000);
              audio.copyToChannel(samples, 0);
              source = context.createBufferSource();
              source.buffer = audio;
              source.connect(context.destination);
              source.onended = () => finish(true);
              source.start();
              prepareNext(next);
              limit(audio.duration * 1000 + 2000, () => finish(false));
            } catch {
              void fallback();
            }
          },
          () => void fallback(),
        );
      else void fallback();
    } else standard();
  }
  const context = hasDaniela() ? unlock() : undefined;
  if (context) {
    let expired = false;
    limit(9000, () => {
      expired = true;
      previous();
    });
    recording(text, context)
      .then((audio) => {
        if (stopped || expired) return;
        clearTimeout(timer);
        if (!audio || context.state !== "running") return previous();
        source = context.createBufferSource();
        source.buffer = audio;
        source.connect(context.destination);
        source.onended = () => finish(true);
        source.start();
        limit(audio.duration * 1000 + 2000, () => finish(false));
      })
      .catch(() => {
        if (!expired && !stopped) {
          clearTimeout(timer);
          previous();
        }
      });
  } else previous();
  return () => {
    if (stopped) return;
    cancelAlex?.();
    stopped = true;
    clearTimeout(timer);
    if (speech && !local) window.speechSynthesis.cancel();
    if (source) {
      source.onended = null;
      source.stop();
    }
  };
}
