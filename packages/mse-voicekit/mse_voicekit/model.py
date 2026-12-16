"""The speech model's listening half and the runtime it needs: fetched once, then kept.

Taught words are compared by sound, so the model's other half, which writes text, isn't
needed. Every file comes from one fixed revision and is checked against its hash. The
download says nothing about the person: they are ordinary requests for public files.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

MODEL_URL = (
    "https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4/resolve/"
    "9cc0018099d977756fb517f2f03c118a7661b661/"
)
RUNTIME_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/"


@dataclass(frozen=True)
class File:
    folder: str  # "model" or "runtime"
    name: str
    size: int
    sha256: str

    @property
    def url(self) -> str:
        return (MODEL_URL if self.folder == "model" else RUNTIME_URL) + self.name


# A device loads one of the two encoders: the smaller one needs a graphics card that can
# calculate with 16 bits, which most have.
FILES = (
    File(
        "model",
        "encoder-fp16.onnx",
        728663,
        "6cedf12c12bf5105f14f8ce2c8147cb3b3ea50bd3279c280c15daea279fe8a70",
    ),
    File(
        "model",
        "encoder-fp16.onnx.data",
        213176832,
        "cf98a431871280f6ebd481d92f6f43577186950a5318e548567c0dea9f36152b",
    ),
    File(
        "model",
        "encoder.onnx",
        863923,
        "54c4b2730e5ab9d4aa07fe8fe5f2c12d6119be672cfe2fab8a3dab5e4caff162",
    ),
    File(
        "model",
        "encoder.onnx.data",
        237529088,
        "e16816f27c11cfb0eb1f18ea5b74cf679a46cbea73710607368637e0b7ef63ff",
    ),
    File(
        "runtime",
        "ort.webgpu.min.mjs",
        70742,
        "329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379",
    ),
    File(
        "runtime",
        "ort-wasm-simd-threaded.asyncify.mjs",
        53457,
        "59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302",
    ),
    File(
        "runtime",
        "ort-wasm-simd-threaded.asyncify.wasm",
        28747738,
        "ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec",
    ),
)


class DownloadError(Exception):
    pass


def home() -> Path:
    """Where the model is kept: ``MSE_VOICEKIT_HOME`` or the OS user-data folder."""
    if env := os.environ.get("MSE_VOICEKIT_HOME"):
        return Path(env)
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return base / "mse-voicekit"


def folder(name: str) -> Path:
    return home() / name


def _there(file: File) -> bool:
    target = folder(file.folder) / file.name
    return target.is_file() and target.stat().st_size == file.size


def missing() -> list[File]:
    return [file for file in FILES if not _there(file)]


def _sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write_manifest() -> None:
    """What the page reads to know the files' sizes and hashes (web/engine-worker.js)."""
    files = {f.name: {"size": f.size, "sha256": f.sha256} for f in FILES if f.folder == "model"}
    target = folder("model") / "manifest.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps({"files": files}, indent=1), encoding="utf-8")


def download(say: Callable[[str], None], source: Path | None = None) -> None:
    """Get the files that are missing: copied from ``source`` (a folder with them, also in
    its subfolders) when they are there, else from the internet."""
    for file in missing():
        target = folder(file.folder) / file.name
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_name(target.name + ".part")
        copy = None
        if source is not None:
            same = (p for p in source.rglob(file.name) if p.stat().st_size == file.size)
            copy = next(same, None)
        say(f"{'copying' if copy else 'fetching'} {file.name} ({file.size / 1e6:.0f} MB)")
        try:
            if copy:
                shutil.copyfile(copy, part)
            else:
                urllib.request.urlretrieve(file.url, part)
        except OSError as exc:
            part.unlink(missing_ok=True)
            raise DownloadError(f"{file.name} could not be fetched: {exc}") from None
        if _sha256(part) != file.sha256:
            part.unlink()
            raise DownloadError(f"{file.name} isn't the expected file; nothing was kept")
        part.replace(target)
    write_manifest()
