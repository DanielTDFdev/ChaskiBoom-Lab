type Library = {
  data: ArrayBuffer;
  offset: number;
  index: Record<string, [number, number]>;
};
let bank: Promise<Library> | undefined;
let enabled = true;
const key = "chaskiboom-lab:1:daniela";
try {
  const saved = localStorage.getItem(key);
  enabled =
    saved === null
      ? localStorage.getItem("chaskiboom-lab:1:alex") !== "yes"
      : saved === "yes";
} catch {}
export const hasDaniela = () => enabled;
export function chooseDaniela(active: boolean) {
  enabled = active;
  if (!active) bank = undefined;
  try {
    localStorage.setItem(key, active ? "yes" : "no");
  } catch {}
}
export function downloadRecordings(signal?: AbortSignal) {
  return (bank ??= fetch("./engine/argentina/daniela-v8.bin", { signal })
    .then(async (response) => {
      if (!response.ok) throw Error("Audio no disponible");
      const data = await response.arrayBuffer();
      const length = new DataView(data).getUint32(0, true);
      const index = JSON.parse(
        new TextDecoder().decode(new Uint8Array(data, 4, length)),
      );
      const offset = 4 + length;
      if (
        !index["Fijate en tu peón."] ||
        !Object.values<[number, number]>(index).every(
          ([start, size]) =>
            start >= 0 && size > 0 && offset + start + size <= data.byteLength,
        )
      )
        throw Error("Audio incompleto");
      return { data, offset, index };
    })
    .catch((e) => {
      bank = undefined;
      throw e;
    }));
}
export async function recording(text: string, ctx: AudioContext) {
  const { data, offset, index } = await downloadRecordings();
  // Prefer whole utterances. For composed explanations join only complete sentences.
  const sentences = index[text] ? [text] : text.split(/(?<=[.!?])\s+/);
  if (!sentences.every((s) => index[s])) return;
  const clips = await Promise.all(
    sentences.map((s) => {
      const [start, size] = index[s];
      return ctx.decodeAudioData(
        data.slice(offset + start, offset + start + size),
      );
    }),
  );
  if (clips.length === 1) return clips[0];
  const length = clips.reduce((n, clip) => n + clip.length, 0);
  const audio = ctx.createBuffer(1, length, ctx.sampleRate);
  let pos = 0;
  for (const clip of clips) {
    audio.copyToChannel(clip.getChannelData(0), 0, pos);
    pos += clip.length;
  }
  return audio;
}
