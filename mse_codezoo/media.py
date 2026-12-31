"""The web files of mse-mediakit, served under ``/media/``: the copy of a page and the frame
that shows it, for the teacher's "Look" (web/classroom.js, web/teacher.js).

Imported only when a file is asked for: the engine runs in Pyodide, where the package isn't.
"""

from __future__ import annotations

from pathlib import Path


def folder() -> Path | None:
    try:
        from mse_mediakit import WEB_DIR
    except ImportError:
        return None
    return WEB_DIR
