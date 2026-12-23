// Generate the tutor's Spanish pronunciation dictionary at build time.
import { phonemize } from "@pipedog/espeak-ng";
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import * as ort from "onnxruntime-web/wasm";
const dir = "public/engine/alex-v1/";
mkdirSync(dir, { recursive: true });
const parts = [];
for (let i = 0; i < 6; i++) {
  const name = "kokoro-q8.part" + i + ".bin";
  const part = readFileSync("node_modules/kokoro-q8-shards/" + name);
  parts.push(part);
  writeFileSync(dir + name, part);
}
const weights = Buffer.concat(parts);
if (
  createHash("sha256").update(weights).digest("hex") !==
  "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"
)
  throw Error("Modelo incompleto");
for (const file of [
  "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
])
  copyFileSync("node_modules/onnxruntime-web/dist/" + file, dir + file);
copyFileSync("node_modules/kokoro-js/voices/em_alex.bin", dir + "alex.bin");
copyFileSync("node_modules/kokoro-js/LICENSE", "public/licenses/kokoro.txt");
const sample =
  "Che, mirá ese alfil. Si lo movés, la reina se lo puede comer. ¿Probamos otra jugada?";
const corpus = [
  sample,
  ...readdirSync("src")
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => readFileSync("src/" + f, "utf8")),
]
  .join(" ")
  .toLowerCase();
const dict = Object.create(null);
for (const word of new Set(corpus.match(/[a-záéíóúüñ]+/g))) {
  let ipa = (await phonemize(word, "es-419", { withStress: true }))
    .trim()
    .replaceAll("jj", "ʃ")
    .replaceAll("ʝ", "ʃ");
  if (
    /^(el|su|sus|tu|tus|la|las|lo|los|un|una|de|del|se|te|le|a|y|o|que|si|por|en|al|con|para|mi|me|nos|sin)$/.test(
      word,
    )
  )
    ipa = ipa.replaceAll("ˈ", "");
  dict[word] = ipa;
}
writeFileSync(
  "public/engine/spanish.js",
  "self.lexicon=" + JSON.stringify(dict) + ";",
);
const { feeds } = await import("./public/kokoro-input.mjs");
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(new Uint8Array(weights), {
  executionProviders: ["wasm"],
});
const style = new Float32Array(readFileSync(dir + "alex.bin").buffer);
const output = await session.run(feeds(ort, sample, dict, style));
const audio = output[session.outputNames[0]].data;
const wav = Buffer.alloc(44 + audio.length * 2);
wav.write("RIFF");
wav.writeUInt32LE(wav.length - 8, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(24000, 24);
wav.writeUInt32LE(48000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(wav.length - 44, 40);
audio.forEach((s, i) =>
  wav.writeInt16LE(
    Math.round(32767 * Math.max(-1, Math.min(1, s))),
    44 + i * 2,
  ),
);
writeFileSync("public/engine/alex.wav", wav);
await session.release();
