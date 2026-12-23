// Spanish subset of the Kokoro 1.0 IPA vocabulary.
const ids = {
  ";": 1,
  ":": 2,
  ",": 3,
  ".": 4,
  "!": 5,
  "?": 6,
  "…": 10,
  " ": 16,
  β: 75,
  ð: 81,
  ɛ: 86,
  ɡ: 92,
  ɪ: 102,
  ʝ: 103,
  ŋ: 112,
  ɲ: 114,
  θ: 119,
  ɾ: 125,
  ʃ: 131,
  ʧ: 133,
  ʊ: 135,
  ɣ: 139,
  ʎ: 143,
  ʒ: 147,
  ˈ: 156,
  ˌ: 157,
  ː: 158,
};
for (const c of "abcdefhijklmnopqrstuvwxyz") ids[c] = c.charCodeAt(0) - 54;
export function feeds(ort, text, dict, style) {
  const phonemes = text
    .toLowerCase()
    .replace(/[a-záéíóúñü]+/g, (w) => dict[w] ?? w);
  const tokens = Array.from(phonemes, (c) => ids[c]).filter(Boolean);
  if (!tokens.length || tokens.length > 510)
    throw Error("Longitud de frase inválida");
  const start = 256 * (tokens.length - 1);
  return {
    input_ids: new ort.Tensor(
      "int64",
      BigInt64Array.from([0, ...tokens, 0], BigInt),
      [1, tokens.length + 2],
    ),
    style: new ort.Tensor("float32", style.slice(start, start + 256), [1, 256]),
    speed: new ort.Tensor("float32", new Float32Array([1.02]), [1]),
  };
}
