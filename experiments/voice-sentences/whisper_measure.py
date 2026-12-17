"""Whisper on CodeZoo's command sentences: free transcription vs. choosing among the allowed
sentences (the decoder scores each one). Prints a table; usage:

    python measure.py MODEL LANG VOICES   e.g. kinit/whisper-small-sk sk lili,child,ljs
"""

import json
import re
import sys
import time
import unicodedata
from pathlib import Path

import soundfile
import torch
from transformers import WhisperForConditionalGeneration, WhisperProcessor
from transformers.modeling_outputs import BaseModelOutput

HERE = Path(__file__).parent
torch.set_num_threads(5)

NUM = {
    "sk": ["jeden", "dva", "tri", "štyri", "päť", "šesť", "sedem", "osem", "deväť", "desať"],
    "en": ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
}
EXTRA = {"sk": {"jedna": 1, "dve": 2}, "en": {}}


def grammar(lang):
    """[(words, meaning)]: every sentence the test allows. Numbers as words (digits are tried
    too)."""
    out = []
    n = list(range(1, 11))
    if lang == "sk":
        adds = {
            "krok": "krok",
            "vľavo": "vľavo",
            "vpravo": "vpravo",
            "zober": "zober",
            "opakuj": "opakuj",
        }

        def num(i):
            return {1: ["jeden", "jedna"], 2: ["dva", "dve"]}.get(i, [NUM["sk"][i - 1]])

        for a in adds:
            out.append(([a], a))
        for a in ["krok", "opakuj"]:
            for x in n:
                out += [([a, w], f"{a} {x}") for w in num(x)]
        for x in n:
            for w in num(x):
                out.append((["vymaž", w], f"delete {x}"))
                out.append((["na", "riadku", w, "vymaž"], f"delete {x}"))
                for a in adds:
                    out.append((["na", "riadku", w, "vlož", a], f"insert {x} {a}"))
                for y in n:
                    for v in num(y):
                        out.append((["zmeň", w, "na", v], f"change {x} {y}"))
                        out.append((["presuň", w, "za", v], f"move {x} {y}"))
                        out.append((["na", "riadku", w, "zmeň", "na", v], f"change {x} {y}"))
                        for a in ["krok", "opakuj"]:
                            out.append((["na", "riadku", w, "zmeň", a, "na", v], f"change {x} {y}"))
                        out.append((["na", "riadku", w, "vlož", "krok", v], f"insert {x} krok {y}"))
    else:
        adds = {
            "step": "step",
            "left": "left",
            "right": "right",
            "pick up": "grab",
            "repeat": "repeat",
        }

        def num(i):
            return [NUM["en"][i - 1]]

        for a, m in adds.items():
            out.append((a.split(), m))
        for a in ["step", "repeat"]:
            for x in n:
                out.append(([a, NUM["en"][x - 1]], f"{a} {x}"))
        for x in n:
            w = NUM["en"][x - 1]
            out.append((["delete", w], f"delete {x}"))
            out.append((["on", "line", w, "delete"], f"delete {x}"))
            for a, m in adds.items():
                out.append((["on", "line", w, "insert", *a.split()], f"insert {x} {m}"))
            for y in n:
                v = NUM["en"][y - 1]
                out.append((["change", w, "to", v], f"change {x} {y}"))
                out.append((["move", w, "after", v], f"move {x} {y}"))
                out.append((["on", "line", w, "change", "to", v], f"change {x} {y}"))
                for a in ["step", "repeat"]:
                    out.append((["on", "line", w, "change", a, "to", v], f"change {x} {y}"))
                out.append((["on", "line", w, "insert", "step", v], f"insert {x} step {y}"))
    return out


def plain(text):
    text = unicodedata.normalize("NFC", text.lower())
    return re.sub(r"[^\w ]+", " ", text).split()


def digits(words, lang):
    """The same sentence with numbers written as digits."""
    table = {w: str(i + 1) for i, w in enumerate(NUM[lang])} | {
        w: str(v) for w, v in EXTRA[lang].items()
    }
    return [table.get(w, w) for w in words]


def main():
    model_id, lang, voices = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
    processor = WhisperProcessor.from_pretrained(model_id)
    model = WhisperForConditionalGeneration.from_pretrained(model_id).eval()
    tok = processor.tokenizer
    english_only = model_id.endswith(".en")
    sentences = json.loads((HERE / f"{lang}.json").read_text("utf-8"))
    cands = grammar(lang)
    # exact text -> meaning, for reading the free transcript
    lookup = {}
    for words, meaning in cands:
        lookup[" ".join(words)] = meaning
        lookup[" ".join(digits(words, lang))] = meaning
    # what the decoder scores: every sentence with words and with digits, as Whisper writes text
    texts, means = [], []
    for words, meaning in cands:
        for form in {" ".join(words), " ".join(digits(words, lang))}:
            texts.append(" " + form[0].upper() + form[1:] + ".")
            means.append(meaning)
    prefix = tok.convert_tokens_to_ids(["<|startoftranscript|>"])
    if not english_only:
        prefix += tok.convert_tokens_to_ids([f"<|{lang}|>", "<|transcribe|>"])
    prefix += tok.convert_tokens_to_ids(["<|notimestamps|>"])
    end = tok.convert_tokens_to_ids("<|endoftext|>")
    # the allowed sentences as a tree of tokens: decoding may only follow it
    trie = {}
    for text, meaning in zip(texts, means, strict=True):
        node = trie
        for t in tok.encode(text, add_special_tokens=False) + [end]:
            node = node.setdefault(t, {})
        node["meaning"] = meaning

    def constrained(enc, width=12):
        """Beam search inside the tree: [(score, meaning)] of finished sentences, best first."""
        beams = [(0.0, [], trie)]
        done = []
        while beams:
            batch = torch.tensor([prefix + toks for _, toks, _ in beams])
            logits = model(
                encoder_outputs=BaseModelOutput(last_hidden_state=enc.expand(len(beams), -1, -1)),
                decoder_input_ids=batch,
            ).logits[:, -1]
            logp = torch.log_softmax(logits.float(), -1)
            grown = []
            for k, (score, toks, node) in enumerate(beams):
                for t, child in node.items():
                    if t == "meaning":
                        continue
                    s = score + logp[k, t].item()
                    if t == end:
                        done.append((s, child["meaning"]))
                    else:
                        grown.append((s, toks + [t], child))
            grown.sort(key=lambda g: -g[0])
            best_done = max((d[0] for d in done), default=-1e9)
            beams = [g for g in grown[:width] if g[0] > best_done - 8]
        return sorted(done, key=lambda d: -d[0])

    print(f"{model_id} {lang}: {len(cands)} sentences ({len(texts)} written forms)")

    for voice in voices:
        tally = {"free": 0, "scored": 0, "sure": 0, "sureWrong": 0, "n": 0}
        times, bad = [], []
        for i, s in enumerate(sentences):
            path = HERE / "a" / f"{lang}-{voice}-{i}.wav"
            if not path.exists():
                continue
            sound, rate = soundfile.read(path, dtype="float32")
            assert rate == 16000
            start = time.perf_counter()
            feats = processor(sound, sampling_rate=16000, return_tensors="pt").input_features
            with torch.no_grad():
                enc = model.model.encoder(feats).last_hidden_state
                kw = {} if english_only else {"language": lang, "task": "transcribe"}
                out = model.generate(
                    encoder_outputs=BaseModelOutput(last_hidden_state=enc), max_new_tokens=40, **kw
                )
                free = tok.decode(out[0], skip_special_tokens=True)
                t_free = time.perf_counter() - start
                ranked = constrained(enc)
            times.append((t_free, time.perf_counter() - start - t_free))
            best = ranked[0][1]
            second = next((sc for sc, m in ranked if m != best), ranked[0][0] - 99)
            margin = ranked[0][0] - second
            free_mean = lookup.get(" ".join(plain(free)))
            tally["n"] += 1
            tally["free"] += free_mean == s["mean"]
            tally["scored"] += best == s["mean"]
            if margin >= 2.0:
                tally["sure"] += 1
                tally["sureWrong"] += best != s["mean"]
            if best != s["mean"] or free_mean != s["mean"]:
                bad.append(f'"{s["text"]}" free="{free.strip()}" scored={best} ({margin:.1f})')
        n = tally["n"]
        tf = sorted(t for t, _ in times)[n // 2]
        ts = sorted(t for _, t in times)[n // 2]
        print(
            f"  {voice:6} free {tally['free']}/{n} | scored {tally['scored']}/{n} | "
            f"sure (margin>=2) {tally['sure']}, of them wrong {tally['sureWrong']} | "
            f"time free {tf:.2f}s, scoring {ts:.2f}s"
        )
        for line in bad[: int(__import__("os").environ.get("SHOW", "8"))]:
            print("     ", line)


main()
