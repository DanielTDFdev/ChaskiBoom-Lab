// Prepare frequently repeated explanations once, on the build machine.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import * as ort from "onnxruntime-node";
import { feeds } from "./public/kokoro-input.mjs";
import { texts } from "./scripts/phrases.mjs";
const dir = "public/engine/alex-v1/";
const target = dir + "frases-051.bin";
const dict = JSON.parse(
  readFileSync("public/engine/spanish.js", "utf8").slice(13, -1),
);
const key = createHash("sha256")
  .update(JSON.stringify([...texts]))
  .update(readFileSync("public/kokoro-input.mjs"))
  .update(
    JSON.stringify(
      [...texts].map((t) =>
        t
          .toLowerCase()
          .match(/[a-záéíóúñü]+/g)
          .map((w) => dict[w]),
      ),
    ),
  )
  .digest("hex");
if (
  !existsSync(target) ||
  !readFileSync(target).subarray(0, 64).equals(Buffer.from(key))
) {
  const weights = Buffer.concat(
    Array.from({ length: 6 }, (_, i) =>
      readFileSync(dir + "kokoro-q8.part" + i + ".bin"),
    ),
  );
  const style = new Float32Array(readFileSync(dir + "alex.bin").buffer);
  const data = new Map();
  const queue = [...texts];
  console.log("Preparando", queue.length, "frases de Alex");
  async function render() {
    const session = await ort.InferenceSession.create(weights, {
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
    });
    while (queue.length) {
      const text = queue.shift();
      const result = await session.run(feeds(ort, text, dict, style));
      const samples = result[session.outputNames[0]].data;
      data.set(
        text,
        Buffer.from(
          Int16Array.from(samples, (v) =>
            Math.round(Math.max(-1, Math.min(1, v)) * 32767),
          ).buffer,
        ),
      );
      if (data.size % 10 === 0) console.log(data.size);
    }
    await session.release();
  }
  await Promise.all([render(), render()]);
  const index = Buffer.from(
    JSON.stringify([...texts].map((t) => [t, data.get(t).length / 2])),
  );
  const header = Buffer.alloc(68 + index.length + (index.length % 2), 32);
  header.write(key);
  header.writeUInt32LE(header.length, 64);
  index.copy(header, 68);
  writeFileSync(
    target,
    Buffer.concat([header, ...Array.from(texts, (t) => data.get(t))]),
  );
}
