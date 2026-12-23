"""Adjust the speech input only. The board and audio index use the original text."""
import re

# Spanish spelling uses a trill initially, after n/l/s, and in rr.
TRILL = re.compile(r"\br|[nls]r|rr", re.I)
PAWN = re.compile(r"\b(?:peón|peones)\b", re.I)


def for_daniela(phonemes):
    # Extend only the trill. Keep taps (ɾ) as in "para" unchanged.
    line = re.sub(r"(?<!r)r(?!r)", "rr", phonemes)
    # Keep both vowels audible within a single word. Before p or b eSpeak
    # may assimilate the final n to m.
    return re.sub(r"(?<!\w)peˈo(nes|[nmŋ])(?!\w)", r"pˌeˈo\1", line)


def speech_input(text, sentences):
    if not (TRILL.search(text) or PAWN.search(text)):
        return [text]
    lines = ["".join(sentence) for sentence in sentences]
    adjusted = [for_daniela(line) for line in lines]
    trills = sum(s.count("rr") for s in adjusted)
    pawns = sum(s.count("pˌeˈo") for s in adjusted)
    if trills != len(TRILL.findall(text)) or pawns != len(PAWN.findall(text)):
        raise ValueError(f"Verificar fonemas para {text!r}: {lines!r}")
    # A complete phoneme block per sentence preserves the original prosody
    # and prevents another spelling-to-sound pass.
    return ["[[" + line + "]]" for line in adjusted]
