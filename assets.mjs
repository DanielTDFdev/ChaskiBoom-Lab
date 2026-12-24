import { cpSync } from "node:fs";
cpSync("audio", "public/engine/argentina", { recursive: true });
import { mkdirSync, copyFileSync, readdirSync } from "node:fs";
for (const d of ["engine", "licenses"])
  mkdirSync("public/" + d, { recursive: true });
for (const file of readdirSync("node_modules/stockfish/src").filter((f) =>
  f.includes("lite-single-"),
))
  copyFileSync(
    "node_modules/stockfish/src/" + file,
    "public/engine/stockfish." + file.split(".").pop(),
  );
for (const pkg of [
  "stockfish",
  "chess.js",
  "chess-classic",
  "@fontsource-variable/cinzel",
  "@fontsource-variable/eb-garamond",
  "react",
  "react-dom",
  "scheduler",
  "workbox-core",
  "lucide-react",
  "@fontsource-variable/manrope",
]) {
  const dir = "node_modules/" + pkg + "/";
  copyFileSync(
    dir + readdirSync(dir).find((f) => /^(license|copying)/i.test(f)),
    "public/licenses/" + pkg.split("/").pop() + ".txt",
  );
}
copyFileSync("LICENSE", "public/licenses/mentor.txt");
copyFileSync("node_modules/stockfish/AUTHORS", "public/licenses/authors.txt");

// Standalone synthesis worker. Keep meSpeak's CommonJS sources and notices intact.
import { readFileSync, writeFileSync } from "node:fs";
const readVoice = (path) =>
  readFileSync("node_modules/mespeak/" + path, "utf8");
writeFileSync(
  "public/engine/voice.js",
  `// meSpeak 2.0.2 (GPL), Spanish worker adapter for Chaskiboom. See credits.html.
const module={exports:{}};
${readVoice("src/ESpeak.js")}
const synthesizer=module.exports;
const require=()=>synthesizer;
${readVoice("src/index.js")}
const reader=module.exports;
reader.loadConfig(${readVoice("src/mespeak_config.json")});
reader.loadVoice(${readVoice("voices/es-la.json")});
self.onmessage=({data:{text,id}})=>{
 const wav=reader.speak(text,{rawdata:true,speed:155});
 self.postMessage({id,wav},wav?[wav]:[]);
};
`,
);
await import("./neural.mjs");
writeFileSync(
  "public/licenses/onnx.txt",
  readFileSync("LICENSE", "utf8").replace(
    /^Copyright.*$/m,
    "Copyright (c) Microsoft Corporation. All rights reserved.",
  ),
);
await import("./common-voice.mjs");
