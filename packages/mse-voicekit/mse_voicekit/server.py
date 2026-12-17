"""The teach page for any word list, without another app: ``mse-voicekit serve``.

Only this computer can open it: browsers give the microphone to localhost, not to a page
from another computer over plain http.
"""

from __future__ import annotations

import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from mse_voicekit import WEB_DIR, model
from mse_voicekit.policy import HEADERS

DEFAULT_PORT = 8795


class Handler(SimpleHTTPRequestHandler):
    # Windows' registry may call these something else, and browsers then refuse them
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
    }

    def __init__(self, *args: Any, words: list[dict[str, Any]] | None, **kwargs: Any) -> None:
        self.words = words
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def translate_path(self, path: str) -> str:
        target = Path(super().translate_path(path))
        first, *rest = target.relative_to(WEB_DIR).parts or ("",)
        if first in ("model", "runtime", "sentences"):  # outside the package: downloaded
            return str(model.folder(first).joinpath(*rest))
        return str(target)

    def do_GET(self) -> None:
        if self.words is None or self.path.split("?")[0] != "/words.json":
            super().do_GET()
            return
        body = json.dumps(self.words).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self) -> None:
        for name, value in HEADERS.items():
            self.send_header(name, value)
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args: object) -> None:
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # on Windows a second server could else share a port that is taken
    allow_reuse_address = sys.platform != "win32"


def make_server(port: int, words: list[dict[str, Any]] | None) -> Server:
    """The server for these word lists (None: the page's own, CodeZoo's commands)."""
    return Server(("127.0.0.1", port), partial(Handler, words=words))
