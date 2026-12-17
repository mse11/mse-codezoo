"""Serves the prototype on http://localhost:8796 with the headers that let WebAssembly use threads.

    python serve.py MODEL_FOLDER SOUNDS_FOLDER

MODEL_FOLDER has the converted sk-*.onnx files (convert/), SOUNDS_FOLDER sk.json and a/*.wav
(wavgen.mjs).

The runtime comes from mse-voicekit's model folder (mse-voicekit download)."""

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parents[2] / "packages" / "mse-voicekit"))
from mse_voicekit import model  # noqa: E402

ROOTS = {
    "runtime": model.folder("runtime"),
    "model": Path(sys.argv[1]),
    "sounds": Path(sys.argv[2]),
}


class Handler(SimpleHTTPRequestHandler):
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
    }

    def translate_path(self, path):
        first, _, rest = path.split("?")[0].lstrip("/").partition("/")
        if first in ROOTS:
            return str(ROOTS[first] / rest)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", 8796), partial(Handler, directory=str(HERE))).serve_forever()
