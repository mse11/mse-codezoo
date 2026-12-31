"""The CodeZoo plugin: a switch in the voice and recording menu, and the recording tab
(web/codezoo.js).

CodeZoo finds it through the entry point in pyproject.toml. It brings pluggy; mse-mediakit by
itself needs neither of the two.
"""

from __future__ import annotations

from typing import Any

import pluggy

from mse_mediakit import WEB_DIR

hookimpl = pluggy.HookimplMarker("codezoo")


@hookimpl
def register_web(register: Any) -> None:
    register("screen-recording", {"": WEB_DIR}, module="codezoo.js", games=True)
