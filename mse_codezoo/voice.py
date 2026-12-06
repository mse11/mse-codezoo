"""Natural voices for read aloud and ``say()``: Piper voice files, spoken in the browser.

A grown-up puts voice files in the voices folder of the CodeZoo folder::

    <CodeZoo folder>/voices/sk_SK-lili-medium.onnx  (+ .onnx.json)

The server only hands those files to the page (``GET /voice-models/<name>.onnx``); the
page speaks with them itself, on the child's device, in any modern browser on any system
(web/neural-voice.js and web/tts-worker.js, with the vendored ONNX Runtime Web and the
Piper phonemizer). Nothing has to be installed on the device and nothing leaves the
classroom: the classroom hub serves the voices the same way.

Voices come from https://huggingface.co/rhasspy/piper-voices; each has a MODEL_CARD with
its own license. A voice serves the language its file name starts with (``sk_...`` for
Slovak). Without a voice for the page's language, or in a browser too old to run it, the
page uses the device's own speech voice, as before.
"""

from __future__ import annotations

import hashlib
import re
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from mse_codezoo.profiles import default_home

# a voice's name, as its files are named and served: letters, digits, "_", "-" and "."
VOICE_NAME = re.compile(r"^[A-Za-z]{2,3}(?:_[A-Za-z]{2})?-[\w.-]+$")


def voices_dir() -> Path:
    """Where voice files go: ``voices`` in the CodeZoo folder (shared by every player)."""
    return default_home() / "voices"


def voice_files(folder: Path | None = None) -> dict[str, Path]:
    """Language code -> the voice file for it (the first by name, when there are several)."""
    folder = folder or voices_dir()
    found: dict[str, Path] = {}
    if not folder.is_dir():
        return found
    for model in sorted(folder.glob("*.onnx")):
        if not model.with_suffix(".onnx.json").is_file():
            continue  # the page needs the voice's config next to it
        if not VOICE_NAME.match(model.stem):
            continue
        lang = model.name.split("_", 1)[0].split("-", 1)[0].lower()
        if lang.isalpha() and len(lang) in (2, 3):
            found.setdefault(lang, model)
    return found


def available(enabled: bool = True) -> dict[str, Any]:
    """What the page needs to know: which languages have a natural voice, each voice's
    name (shown in the page's tooltips) and where its two files are served. Not
    ``enabled`` (``codezoo serve --device-voice``): none, so every device uses its own."""
    files = voice_files() if enabled else {}
    return {
        "engine": "browser" if files else None,
        "langs": sorted(files),
        "voices": {lang: path.stem for lang, path in files.items()},
        "models": {
            lang: {"model": f"voice-models/{path.name}", "config": f"voice-models/{path.name}.json"}
            for lang, path in files.items()
        },
    }


def model_file(name: str) -> Path | None:
    """The file behind ``/voice-models/<name>``: one of the voices' own two files, nothing
    else from the folder."""
    for path in voice_files().values():
        if name in (path.name, f"{path.name}.json"):
            return path.parent / name
    return None


# --- the voices CodeZoo fetches by itself --------------------------------------------------

# One fixed revision of https://huggingface.co/rhasspy/piper-voices, so every computer gets
# the same files; each file is checked against its size and MD5 (the list the repository
# publishes, voices.json) before it goes into the voices folder.
REPOSITORY = (
    "https://huggingface.co/rhasspy/piper-voices/resolve/b9110752e0ab85cfcf6fc4606b9a08df4c5c1c25/"
)
USER_AGENT = "CodeZoo"  # no names or addresses go with the request


@dataclass(frozen=True)
class Download:
    """A voice CodeZoo fetches when a language has none: its files, as they are saved in the
    voices folder, each with where it comes from, its size and its MD5."""

    lang: str
    name: str
    files: tuple[tuple[str, str, int, str], ...]  # (saved as, path in the repository, size, md5)
    credit: str  # what the voice's license asks to say (shown when it is fetched)

    @property
    def size(self) -> int:
        return sum(size for _saved, _path, size, _md5 in self.files)


def _download(lang: str, name: str, where: str, sizes: dict[str, tuple[int, str]], credit: str):
    """A voice's three files in the repository folder ``where``: its card, its config and its
    model (the model last: see download_voice)."""
    return Download(
        lang,
        name,
        (
            (f"{name}.MODEL_CARD.txt", f"{where}MODEL_CARD", *sizes["card"]),
            (f"{name}.onnx.json", f"{where}{name}.onnx.json", *sizes["config"]),
            (f"{name}.onnx", f"{where}{name}.onnx", *sizes["model"]),
        ),
        credit,
    )


DOWNLOADS = (
    _download(
        "sk",
        "sk_SK-lili-medium",
        "sk/sk_SK/lili/medium/",
        {
            "card": (453, "d4ced471bc64a7faa2d311b97139637e"),
            "config": (6151, "ba644890caae34c62b113d50fa42e942"),
            "model": (63221984, "d3162cda3ebc9f5ad950a23bc0901fe1"),
        },
        "Slovak voice lili: recordings CC0; fine-tuned from a voice trained on Hi-Fi TTS "
        "(reader 92, Cori Samuel; Bakhturina, Lavrukhin, Ginsburg, Zhang, NVIDIA 2021), CC BY 4.0.",
    ),
    _download(
        "en",
        "en_US-ljspeech-medium",
        "en/en_US/ljspeech/medium/",
        {
            "card": (517, "5ad31d314786587d4f97effb0b716d61"),
            "config": (4972, "0668112b8b3ac5bb4b12c2b1a366776a"),
            "model": (63531379, "109d552e9dd78d92d1169a7edd6de38d"),
        },
        "English voice ljspeech: LJ Speech dataset, public domain.",
    ),
)


class DownloadError(Exception):
    """A voice could not be fetched; the devices keep their own voice."""


def missing_downloads(folder: Path | None = None) -> list[Download]:
    """The voices CodeZoo would fetch: for each language it brings one for, unless the folder
    already has a voice for that language (a grown-up's own choice stays)."""
    have = voice_files(folder)
    return [download for download in DOWNLOADS if download.lang not in have]


def download_voice(
    download: Download,
    folder: Path | None = None,
    progress: Callable[[int, int], None] | None = None,
    opener: Callable[..., Any] = urllib.request.urlopen,
) -> Path:
    """Fetch one voice into the voices folder; returns its model file. Each file is written
    to a ``.part`` file, checked (size and MD5), and only then renamed: the model last, so
    the voice appears (voice_files) only when every file of it is there and right.
    ``progress(done, total)`` is told the bytes so far."""
    folder = folder or voices_dir()
    folder.mkdir(parents=True, exist_ok=True)
    done = 0
    for saved, path, size, md5 in download.files:
        target = folder / saved
        if target.is_file() and target.stat().st_size == size:
            done += size
            continue
        part = folder / f"{saved}.part"
        digest = hashlib.md5()  # noqa: S324 - the repository's published checksum, not security
        request = urllib.request.Request(REPOSITORY + path, headers={"User-Agent": USER_AGENT})
        try:
            with opener(request, timeout=60) as response, part.open("wb") as out:
                while chunk := response.read(1 << 20):
                    out.write(chunk)
                    digest.update(chunk)
                    done += len(chunk)
                    if progress:
                        progress(done, download.size)
        except OSError as exc:  # no network, a refused or broken connection
            part.unlink(missing_ok=True)
            raise DownloadError(f"{saved}: {exc}") from exc
        if part.stat().st_size != size or digest.hexdigest() != md5:
            part.unlink(missing_ok=True)
            raise DownloadError(f"{saved}: the file that arrived is not the expected one")
        part.replace(target)
    return folder / f"{download.name}.onnx"
