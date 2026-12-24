import { feeds } from "./kokoro-input.mjs";
import "./engine/spanish.js";
import * as ort from "./engine/alex-v1/ort.wasm.min.mjs";
const base = new URL("./engine/alex-v1/", self.location.href);
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = base.href;
async function read(name) {
  const response = await fetch(new URL(name, base));
  if (!response.ok) throw Error(name);
  return response.arrayBuffer();
}
async function readPhrases() {
  const buf = await read("frases-051.bin");
  const start = new DataView(buf).getUint32(64, true);
  const entries = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buf, 68, start - 68)),
  );
  const phrases = new Map();
  let offset = start;
  for (const [text, length] of entries) {
    phrases.set(text, new Int16Array(buf, offset, length));
    offset += length * 2;
  }
  return phrases;
}
async function load() {
  const common = readPhrases().catch(() => new Map());
  const style = new Float32Array(await read("alex.bin"));
  const weights = new Uint8Array(92361116); // Kokoro 1.0 Q8
  let offset = 0;
  for (let i = 0; i < 6; i++) {
    const chunk = new Uint8Array(await read("kokoro-q8.part" + i + ".bin"));
    weights.set(chunk, offset);
    offset += chunk.length;
    postMessage({ progress: i + 1 });
  }
  const session = await ort.InferenceSession.create(
    weights.subarray(0, offset),
    { executionProviders: ["wasm"] },
  );
  return { session, style, common: await common };
}
let prepared;
let pending;
let busy = false;
let model;
self.onmessage = async ({ data }) => {
  pending = data;
  if (busy) return;
  busy = true;
  try {
    model ??= await load();
    while (pending) {
      const { id, text, preview } = pending;
      pending = undefined;
      if (!text) {
        postMessage({ id });
        continue;
      }
      const { session, style, common } = model;
      if (preview && (common.has(text) || prepared?.text === text)) continue;
      let samples;
      if (common.has(text))
        samples = Float32Array.from(common.get(text), (s) => s / 32767);
      else if (prepared?.text === text) {
        samples = prepared.samples;
        prepared = undefined;
      } else {
        try {
          const output = await session.run(
            feeds(ort, text, self.lexicon, style),
          );
          samples = output[session.outputNames[0]].data;
        } catch (e) {
          if (!preview) postMessage({ id, error: String(e) });
          continue;
        }
      }
      if (preview) prepared = { text, samples };
      else postMessage({ id, samples }, [samples.buffer]);
    }
  } catch (e) {
    postMessage({ error: String(e) });
  } finally {
    busy = false;
  }
};
