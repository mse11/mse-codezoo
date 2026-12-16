"""The voice trial's own little server: fetches the speech model once, then serves the page.

What a person says must not leave this computer: every file comes from here, and the page
is told to connect to nothing else (POLICY).

    uv run python experiments/voice-trial/serve.py

Only this computer can open it (127.0.0.1), and the browser allows the microphone there.
"""

from __future__ import annotations

import hashlib
import json
import sys
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from mse_codezoo.voice import voice_files

HERE = Path(__file__).resolve().parent
WEB = HERE.parents[1] / "mse_codezoo" / "web"
MODEL = HERE / "models" / "nano-q4"
# one fixed revision, so every computer gets the same files; public, no login needed
MODEL_URL = (
    "https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4/resolve/"
    "9cc0018099d977756fb517f2f03c118a7661b661/"
)
# what runs the model (ONNX Runtime Web, MIT): file -> sha256
RUNTIME = HERE / "models" / "ort"
RUNTIME_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/"
RUNTIME_FILES = {
    "ort.webgpu.min.mjs": "329cd956772397a1aedd668e911195d39afefb182f6fc14aafa4f08ac8d8f379",
    "ort-wasm-simd-threaded.asyncify.mjs": "59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302",  # noqa: E501
    "ort-wasm-simd-threaded.asyncify.wasm": "ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec",  # noqa: E501
}
PORT = 8790

# The browser enforces this: scripts only from here, and no connection to anywhere else.
# (blob: is how CodeZoo's own voice starts its phonemizer, and how its sound is played)
POLICY = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval' blob:",
        "worker-src 'self' blob:",
        "connect-src 'self'",
        "media-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ]
)


def sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def fetch(url: str, target: Path, expected: str) -> None:
    """Download one file, and keep it only if it is exactly the expected one."""
    part = target.with_name(target.name + ".part")
    urllib.request.urlretrieve(url, part)
    if sha256(part) != expected:
        part.unlink()
        sys.exit(f"{target.name} arrived damaged; run this again")
    part.replace(target)


def fetch_runtime() -> None:
    """Download what runs the model, unless it is here already."""
    RUNTIME.mkdir(parents=True, exist_ok=True)
    for name, expected in RUNTIME_FILES.items():
        target = RUNTIME / name
        if not target.is_file() or sha256(target) != expected:
            print(f"fetching {name}", flush=True)
            fetch(RUNTIME_URL + name, target, expected)


def fetch_model() -> None:
    """Download the model files that are missing, and check each against its hash."""
    MODEL.mkdir(parents=True, exist_ok=True)
    manifest = MODEL / "manifest.json"
    if not manifest.is_file():
        urllib.request.urlretrieve(MODEL_URL + manifest.name, manifest)
    for name, about in json.loads(manifest.read_text("utf-8"))["files"].items():
        target = MODEL / name
        if target.is_file() and target.stat().st_size == about["size"]:
            continue
        print(f"fetching {name} ({about['size'] / 1e6:.0f} MB)", flush=True)
        fetch(MODEL_URL + name, target, about["sha256"])


class Handler(SimpleHTTPRequestHandler):
    # Windows' registry may call these something else, and browsers then refuse them
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
    }

    def translate_path(self, path: str) -> str:
        # CodeZoo's own voice (to speak the commands by itself) comes from where it lives
        path = path.split("?", 1)[0]
        for prefix, folder in (("/web/", WEB), ("/voice-models/", None)):
            if path.startswith(prefix):
                name = path.removeprefix(prefix)
                if folder is None:
                    files = {f.name: f for f in voice_files().values()}
                    model = files.get(name.removesuffix(".json"))
                    if model is None:
                        return str(HERE / "missing")
                    return str(model.with_name(name))
                return str(folder / Path(super().translate_path("/" + name)).relative_to(HERE))
        return super().translate_path(path)

    def do_GET(self) -> None:
        if self.path == "/voices.json":
            body = json.dumps({lang: f.name for lang, f in voice_files().items()}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self) -> None:
        # a cross-origin isolated page may use several threads (the WebAssembly version needs them)
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Security-Policy", POLICY)
        self.send_header("Permissions-Policy", "microphone=(self), camera=(), geolocation=()")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_message(self, *args: object) -> None:
        pass


if __name__ == "__main__":
    fetch_runtime()
    fetch_model()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(HERE)))
    print(f"Voice trial: http://localhost:{PORT}/  (Ctrl+C ends it)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
