"""Fetch the chosen CC0 animal recordings, verify their licence, and make short mono MP3s.

usage: python scripts/build_animal_sounds.py <download dir> <output dir> <ffmpeg> [animal ...]
Needs numpy and an ffmpeg with libmp3lame (e.g. the one in the imageio-ffmpeg package).
Writes <output>/<animal>.mp3 and <output>/credits.json, from which
mse_codezoo/web/animal-sounds/CREDITS.md is written by hand. Freesound pages are checked for
the CC0 deed before anything is downloaded.
"""

import html
import json
import re
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

import numpy as np

WORK, OUT, FFMPEG = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
IA = "https://archive.org/download/SSE_Library_ANIMALS/"
CC0 = "creativecommons.org/publicdomain/zero/1.0"
RATE = 44100

# animal: (source, id or path, longest clip in seconds, playback-rate factor for derived voices)
PICKS = {
    "lion": ("ia", "CAT WILD/ANMLWcat_Short lion roars_CS_USC.wav", 3.0, 1),
    "tiger": ("fs", 263115, 3.5, 1),
    "elephant": ("fs", 527845, 2.5, 1),
    "hippo": ("fs", 759858, 2.7, 1),
    "rhino": ("fs", 535810, 3.0, 1),
    "zebra": ("fs", 850661, 3.4, 1),
    "hyena": ("fs", 680845, 2.0, 1),
    "gorilla": ("fs", 397054, 3.2, 1),
    "monkey": ("fs", 879962, 3.0, 1),
    "lemur": ("fs", 874273, 3.0, 1),
    "fox": ("fs", 554308, 2.5, 1),
    "bee": ("fs", 481647, 2.0, 1),
    "penguin": ("fs", 150873, 3.0, 1),
    "cat": ("fs", 110011, 1.6, 1),
    "dog": ("fs", 328729, 2.0, 1),
    "pig": ("fs", 442906, 1.0, 1),
    "horse": ("fs", 868300, 3.0, 1),
    "chick": ("fs", 826677, 2.0, 1),
    "mouse": ("fs", 727114, 1.5, 1),
    "rabbit": ("fs", 875087, 1.2, 1),
    "owl": ("fs", 655380, 3.5, 1),
    "hedgehog": ("fs", 528183, 2.5, 1),
    "whale": ("fs", 88449, 4.0, 1),
    "dolphin": ("fs", 437947, 2.5, 1),
    "frog": ("fs", 866772, 1.2, 1),
    "turtle": ("fs", 850006, 0.6, 1),
    "flamingo": ("fs", 852645, 2.5, 1),
    "parrot": ("fs", 846538, 2.5, 1),
    # made-up animals: real voices, changed (a higher horse, a slower, deeper lion)
    "unicorn": ("fs", 856359, 2.5, 1.3),
    "dragon": ("ia", "CAT WILD/ANMLWcat_Lion roars & snarls 1_CS_USC.wav", 3.5, 0.72),
}


def curl(url, target=None):
    time.sleep(0.8)
    args = ["curl", "-sSL", "--fail", "-A", "Mozilla/5.0", url]
    if target:
        subprocess.run([*args, "-o", str(target)], check=True)
        return None
    return subprocess.run(args, capture_output=True, text=True, encoding="utf-8", check=True).stdout


def freesound(sid):
    page = curl(f"https://freesound.org/s/{sid}/")
    if CC0 not in page:
        raise SystemExit(f"freesound {sid} is not CC0")
    mp3 = re.search(r'data-mp3="([^"]+)"', page).group(1).replace("-lq.mp3", "-hq.mp3")
    user = re.search(r'/people/([^/"]+)/sounds/' + str(sid), page).group(1)
    title = html.unescape(re.search(r'<meta property="og:title" content="([^"]*)"', page).group(1))
    return mp3, {
        "title": title,
        "author": urllib.parse.unquote(user),
        "url": f"https://freesound.org/people/{user}/sounds/{sid}/",
        "license": "CC0 1.0",
    }


def decode(path, factor=1):
    """mono float32 at RATE; a factor != 1 plays it faster/higher (or slower/deeper)."""
    raw = subprocess.run(
        [
            FFMPEG,
            "-v",
            "error",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            str(int(RATE / factor)),
            "-f",
            "f32le",
            "-",
        ],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, np.float32)  # read back as RATE: resampled by `factor`


def loudest(x, seconds):
    """the loudest stretch of `seconds`, then trimmed of quiet at both ends."""
    n = int(seconds * RATE)
    if len(x) > n:
        total = np.concatenate([[0.0], np.cumsum(x.astype(np.float64) ** 2)])
        start = int(np.argmax(total[n:] - total[:-n]))
        x = x[start : start + n]
    run = np.concatenate([[0.0], np.cumsum(np.abs(x).astype(np.float64))])
    env = np.pad((run[1024:] - run[:-1024]) / 1024, (512, 511), mode="edge")
    loud = np.nonzero(env > env.max() * 0.06)[0]
    a, b = max(loud[0] - 1500, 0), min(loud[-1] + 4000, len(x))
    return x[a:b]


def encode(x, target):
    x = x - x.mean()
    fade_in, fade_out = int(0.01 * RATE), int(0.12 * RATE)
    x[:fade_in] *= np.linspace(0, 1, fade_in)
    x[-fade_out:] *= np.linspace(1, 0, fade_out)
    pcm = WORK / "tmp.f32"
    pcm.write_bytes(x.astype(np.float32).tobytes())
    # highpass removes wind rumble; loudnorm evens out loudness; a hard peak limit keeps it soft
    subprocess.run(
        [
            FFMPEG,
            "-v",
            "error",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-i",
            str(pcm),
            "-af",
            "highpass=f=60,loudnorm=I=-18:TP=-2:LRA=11,alimiter=limit=0.8",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "64k",
            str(target),
        ],
        check=True,
    )


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    credits = {}
    only = set(sys.argv[4:])
    for animal, (kind, ref, seconds, factor) in PICKS.items():
        if only and animal not in only:
            continue
        if kind == "fs":
            url, credit = freesound(ref)
            source = WORK / f"fs-{ref}.mp3"
        else:
            url = IA + urllib.parse.quote(ref)
            credit = {
                "title": Path(ref).stem,
                "author": "USC Cinema / Sunset Editorial (SSE Library: ANIMALS)",
                "url": "https://archive.org/details/SSE_Library_ANIMALS",
                "license": "CC0 1.0",
            }
            source = WORK / f"ia-{Path(ref).stem}.wav"
        if not source.exists():
            curl(url, source)
        clip = loudest(decode(source, factor).copy(), seconds)
        encode(clip, OUT / f"{animal}.mp3")
        if factor != 1:
            credit["changed"] = f"played at {factor}x speed"
        credits[animal] = credit
        print(
            f"{animal:<10} {len(clip) / RATE:4.1f}s  {credit['title'][:50]}  ({credit['author']})"
        )
    path = OUT / "credits.json"
    old = json.loads(path.read_text(encoding="utf-8")) if only and path.exists() else {}
    path.write_text(
        json.dumps({**old, **credits}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


main()
