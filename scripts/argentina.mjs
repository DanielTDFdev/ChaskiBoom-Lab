import { texts } from "./phrases.mjs";
import { names } from "../src/chess.ts";
import { readFileSync } from "node:fs";
const phrases = new Set(texts);
const add = (...lines) => lines.forEach((t) => phrases.add(t));
const pieces = Object.values(names);
for (const name of pieces) {
  const female = ["dama", "torre"].includes(name);
  const piece = (female ? "la " : "el ") + name;
  const target = (female ? "la " : "al ") + name;
  add(
    "Tu oponente podría mover su " + name + " acá.",
    "Tu oponente puede mover " + piece + " así.",
    "Por ahora no podés mover tu " + name + ". Probá con otra pieza.",
    "No podés capturar su " + name + " de inmediato.",
  );
  if (name === "rey") continue;
  add(
    "Ojo con ese caballo. Desde ahí ataca tu " + name + ".",
    "Capturaste " + target + " de tu oponente.",
    "Tu oponente capturó tu " + name + ".",
    "Así le da una mano a " +
      (female ? "esta " : "este ") +
      name +
      ", que está bajo ataque.",
    "Desde acá protege " + target + ".",
    "Te llevás su " + name + ".",
    "Desde ahí atacás su " + name + ".",
    "Así protegés tu " + name + ".",
    "Así protegés tu " + name + ", que está bajo ataque.",
    "Podés responder capturando su " + name + ".",
    "Por ahora, diste tu " + name + " por un peón.",
  );
  for (const verb of ["Desde acá ataca ", "También ataca "])
    add(verb + target + " de tu oponente.", verb + "tu " + name + ".");
  if (["torre", "alfil", "dama"].includes(name)) {
    add(
      "Fijate cómo le abre paso " + (female ? "a " + piece : target) + ".",
      "También le abre paso " + (female ? "a " + piece : target) + ".",
    );
  }
  for (const other of pieces) {
    add(
      "Sí, su " + other + " puede capturar tu " + name + ".",
      "Ojo, su " + other + " podría capturar tu " + name + ".",
      "Tu oponente podría capturar tu " + name + " con su " + other + ".",
    );
    if (["alfil", "torre", "dama"].includes(other))
      add(
        "Al dejar libre el camino, " +
          (other === "alfil" ? "el " : "la ") +
          other +
          " ahora ataca " +
          target +
          ".",
      );
  }
}
for (const file of ["mentor", "discussion", "useDiscussion", "demo", "chess"]) {
  const code = readFileSync("src/" + file + ".ts", "utf8");
  for (const [, t] of code.matchAll(/"([A-ZÁÉÍÓÚ¿¡][^"\n]{8,}[.!?])"/g)) {
    if (!t.includes("http") && !/[a-h][1-8]/i.test(t) && t.length <= 150)
      add(t);
  }
}
add(
  "¿Y si probamos algo distinto?",
  "Fijate en esta jugada.",
  "Yo movería acá.",
  "Así también pelea por el centro.",
  "Ganás espacio en el centro.",
  "Además, le abrís paso al alfil.",
  "Tu rey queda en jaque.",
  "Ojo, también te pueden comer la pieza que acabás de mover.",
  "Podés capturar la pieza que acaba de mover.",
  "Desde ahí jugaría así.",
  "¿Y si probamos algo distinto? Fijate en esta jugada.",
  "La posición volvió a quedar como estaba. Jugá la que vos elijas.",
);
console.log(JSON.stringify([...phrases]));
