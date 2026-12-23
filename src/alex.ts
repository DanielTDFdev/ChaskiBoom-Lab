let worker: Worker | undefined;
const recent = new Map<string, Float32Array<ArrayBuffer>>();
let current = 0;
let useAlex = false;
try {
  useAlex = localStorage.getItem("chaskiboom-lab:1:alex") === "yes";
} catch {}
export function selected() {
  return useAlex;
}
export function selectAlex(value: boolean) {
  useAlex = value;
  try {
    localStorage.setItem("chaskiboom-lab:1:alex", value ? "yes" : "no");
  } catch {}
  if (!value) {
    recent.clear();
    closeWorker();
  }
}
function closeWorker() {
  worker?.terminate();
  worker = undefined;
}
// A preview never plays audio or changes the active phrase.
export function prepareNext(text?: string) {
  if (worker && text && !recent.has(text))
    worker.postMessage({ text, preview: true });
}
export function synthesize(
  text: string,
  ready: (samples: Float32Array<ArrayBuffer>) => void,
  fail: () => void,
  progress?: (n: number) => void,
) {
  const id = ++current;
  let stopped = false;
  const saved = recent.get(text);
  if (saved) {
    queueMicrotask(() => {
      if (!stopped && id === current) ready(saved);
    });
    return () => {
      stopped = true;
    };
  }
  const timeout = setTimeout(error, text ? 25000 : 180000);
  function error() {
    if (stopped || id !== current) return;
    stopped = true;
    clearTimeout(timeout);
    closeWorker();
    fail();
  }
  try {
    const engine = (worker ??= new Worker("./alex-worker.js", {
      type: "module",
    }));
    engine.onerror = error;
    engine.onmessage = ({ data }) => {
      if (stopped || id !== current) return;
      if (data.error && (!data.id || data.id === id)) return error();
      if (data.progress) return progress?.(data.progress);
      if (data.id !== id) return;
      clearTimeout(timeout);
      stopped = true;
      if (text) {
        if (recent.size >= 16) recent.delete(recent.keys().next().value!);
        recent.set(text, data.samples);
      }
      ready(data.samples);
    };
    engine.postMessage({ id, text });
  } catch {
    error();
  }
  return () => {
    clearTimeout(timeout);
    if (!stopped && id === current && !text) closeWorker();
    stopped = true;
  };
}
