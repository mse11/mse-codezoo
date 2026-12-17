"""Serves the prototype on http://localhost:8796 with the headers that let WebAssembly use threads.

    python serve.py MODEL_FOLDER SOUNDS_FOLDER

MODEL_FOLDER has the converted sk-*.onnx files (convert/), SOUNDS_FOLDER sk.json and a/*.wav
(wavgen.mjs). Record mode saves your own readings there too, as a/sk-VOICE-N.wav.

The runtime comes from mse-voicekit's model folder (mse-voicekit download)."""

import re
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


RECORDING = re.compile(r"/record/(sk-[a-z0-9]{1,20}-[0-9]{1,3}\.wav)")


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

    def do_POST(self):
        """Saves one recorded sentence (record mode) next to the computer voices' sounds."""
        name = RECORDING.fullmatch(self.path)
        size = int(self.headers.get("Content-Length", 0))
        if not name or not 44 < size < 5_000_000:
            self.send_error(400)
            return
        body = self.rfile.read(size)
        if body[:4] != b"RIFF" or body[8:12] != b"WAVE":
            self.send_error(400)
            return
        (ROOTS["sounds"] / "a" / name[1]).write_bytes(body)
        self.send_response(204)
        self.end_headers()

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 8796), partial(Handler, directory=str(HERE)))
print("Open http://localhost:8796 in Chrome or Edge (Ctrl+C stops the server).", flush=True)
server.serve_forever()
