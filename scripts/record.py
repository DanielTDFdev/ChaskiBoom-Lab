"""Render whole tutor utterances with Piper. Publish the audio, never the model."""
import hashlib
import json
from pronunciation import speech_input, PAWN
from pathlib import Path
import struct
import urllib.request

import lameenc
from piper import PiperVoice
from piper.config import SynthesisConfig
import onnxruntime as ort

base = "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_AR/daniela/high/"
model = "es_AR-daniela-high.onnx"
for name, checksum in [(model,"e373fb657c93877dbc438badeadff4cb"),
                       (model+".json","b68d699a1779d98ee94c0cd9a08ba95b"),
                       ("MODEL_CARD","1e357c5feb1d21ab92edad22503244ac")]:
    urllib.request.urlretrieve(base+name, name)
    if hashlib.md5(Path(name).read_bytes()).hexdigest() != checksum:
        raise ValueError("Revisar la fuente y la licencia de " + name)

voice = PiperVoice.load(model)
options = ort.SessionOptions()
options.intra_op_num_threads = 2
voice.session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])
config = SynthesisConfig(length_scale=1.04, noise_scale=0.55, noise_w_scale=0.72)
def record(line):
    sentences = speech_input(line, voice.phonemize(line))
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(64)
    encoder.set_in_sample_rate(22050)
    encoder.set_channels(1)
    encoder.set_quality(2)
    chunks = [c.audio_int16_bytes for part in sentences for c in voice.synthesize(part, syn_config=config)]
    raw = (b'\x00\x00' * 3307).join(chunks)
    assert len(raw) > 8000
    return bytes(encoder.encode(raw) + encoder.flush())

out = Path("clips")
out.mkdir(exist_ok=True)
prior = Path("original/engine/argentina/daniela-v6.bin").read_bytes()
offset = struct.unpack("<I",prior[:4])[0] + 4
previous = json.loads(prior[4:offset])
index = {}
audio = bytearray()
for i, line in enumerate(json.loads(Path("phrases.json").read_text())):
    if line in previous and not PAWN.search(line):
        start, size = previous[line]
        clip = prior[offset+start:offset+start+size]
    else:
        clip = record(line)
    if line == "Fijate en tu peón.":
        (out/"daniela.mp3").write_bytes(clip)
    index[line] = [len(audio),len(clip)]
    audio.extend(clip)
    if i % 50 == 0:
        print(f"::notice::Grabadas {i+1} frases")
header = json.dumps(index,ensure_ascii=False).encode()
(out/"daniela-v8.bin").write_bytes(struct.pack("<I",len(header)) + header + audio)
(out/"LICENSE.txt").write_text("Chaskiboom Chess Tutor, DanielTDFdev. Grabaciones sintetizadas y codificadas en MP3 con Piper, voz argentina Daniela de larcanio. Datos OpenSLR 61 (Google y colaboradores). CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/\n"+base+"MODEL_CARD\n"+Path("MODEL_CARD").read_text())
print(f"::notice::Listas {len(index)} frases en {len(audio)} bytes")
